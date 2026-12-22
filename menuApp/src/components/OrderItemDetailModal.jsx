// src/components/OrderItemDetailModal.jsx
import React, { useState } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Image,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS, SHADOWS } from '../theme/colors';
import { resolveMediaUrl } from '../services/api';

export const OrderItemDetailModal = (props) => props.visible && props.item
  ? <OrderItemDetailModalContent key={props.item._id} {...props} />
  : null;

const OrderItemDetailModalContent = ({
  item,
  visible,
  onClose,
  stockLimit,
  categories = [],
  cart = [],
  onSetItemQuantity,
  onRemoveFromCart,
}) => {
  const hasVariants = Boolean(item && Array.isArray(item.variants) && item.variants.length > 0);
  const custom = item.customWeights || [];
  const presets = item.variants || [];
  const choices = [...presets, ...custom];
  const [selectedVariantIndex, setSelectedVariantIndex] = useState(item.startCustom ? presets.length : 0);
  const customIndex = selectedVariantIndex - presets.length;
  const [quantity, setQuantity] = useState(() => {
    const id = hasVariants ? `${item._id}_${choices[selectedVariantIndex].weight}` : String(item._id);
    return cart.find((line) => line.id === id)?.quantity ?? 1;
  });

  const currentVariant = hasVariants ? choices[selectedVariantIndex] : null;
  const hasSingleOffer = !hasVariants && Boolean(item.offer) && Boolean(item.offerPrice);
  const currentPrice = currentVariant
    ? Number(currentVariant.offerPrice || currentVariant.price)
    : Number(hasSingleOffer ? item.offerPrice : item.price);
  const originalPrice = hasSingleOffer ? Number(item.price) : null;

  const cartItemId = currentVariant
    ? `${item._id}_${currentVariant.weight}`
    : String(item._id);
  const existingInCart = cart.find((c) => c.id === cartItemId);
  const maxQty = stockLimit ? Math.min(5, stockLimit(item._id, currentVariant?.weight || '')) : existingInCart ? Math.max(5, existingInCart.quantity) : 5;

  const categoryObj = categories.find((c) => String(c._id) === String(item.categoryId));
  const categoryName = categoryObj ? categoryObj.name : 'Cake Special';
  const imageUri = resolveMediaUrl(item.image);

  const handleSelectVariant = (idx) => {
    setSelectedVariantIndex(idx);
    const nextVariant = choices[idx] || null;
    const nextCartId = nextVariant ? `${item._id}_${nextVariant.weight}` : String(item._id);
    const nextExisting = cart.find((c) => c.id === nextCartId);
    setQuantity(nextExisting ? nextExisting.quantity : 1);
  };

  const handleDecrease = () => {
    const next = Math.max(0, quantity - 1);
    setQuantity(next);
    if (next === 0 && existingInCart) {
      onRemoveFromCart(cartItemId);
    }
  };

  const handleIncrease = () => {
    setQuantity((prev) => Math.min(maxQty, prev + 1));
  };

  const handleConfirm = () => {
    if (quantity === 0) {
      if (existingInCart) onRemoveFromCart(cartItemId);
      onClose();
      return;
    }
    onSetItemQuantity(item, currentVariant, quantity);
    onClose();
  };

  const totalPrice = currentPrice * quantity;

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          {/* Floating Close Button */}
          <TouchableOpacity style={styles.floatingCloseBtn} onPress={onClose} accessibilityLabel="Close">
            <Ionicons name="close" size={20} color={COLORS.textWhite} />
          </TouchableOpacity>

          <ScrollView showsVerticalScrollIndicator={false}>
            {/* Image Header */}
            <View style={styles.heroBox}>
              {imageUri ? (
                <Image source={{ uri: imageUri }} style={styles.heroImage} resizeMode="cover" />
              ) : (
                <View style={styles.heroFallback}>
                  <View style={styles.heroFallbackIcon}>
                    <Ionicons name="gift" size={38} color={COLORS.primary} />
                  </View>
                  <Text style={styles.heroFallbackName}>{item.name}</Text>
                </View>
              )}

              <View style={styles.heroBadgesRow}>
                <View style={styles.categoryBadge}>
                  <Text style={styles.categoryBadgeText}>{categoryName}</Text>
                </View>
                {hasSingleOffer && (
                  <View style={styles.offerBadge}>
                    <Ionicons name="sparkles" size={11} color={COLORS.textWhite} />
                    <Text style={styles.offerBadgeText}>SPECIAL OFFER</Text>
                  </View>
                )}
              </View>
            </View>

            {/* Details Content */}
            <View style={styles.content}>
              <Text style={styles.itemTitle}>{item.name}</Text>
              <View style={styles.priceRow}>
                <Text style={styles.currentPrice}>₹{currentPrice}</Text>
                {originalPrice ? (
                  <Text style={styles.originalPrice}>₹{originalPrice}</Text>
                ) : null}
                {existingInCart && (
                  <View style={styles.inCartPill}>
                    <Text style={styles.inCartText}>{existingInCart.quantity} in cart</Text>
                  </View>
                )}
              </View>

              {item.description ? (
                <View style={styles.descCard}>
                  <Text style={styles.descHeading}>Cake Description & Flavor</Text>
                  <Text style={styles.descBody}>{item.description}</Text>
                </View>
              ) : null}

              {hasVariants && (
                <View style={styles.variantsSection}>
                  <Text style={styles.variantsLabel}>Select Cake Weight / Size *</Text>
                  <View style={styles.variantsGrid}>
                    {item.variants.map((v, idx) => {
                      const isSelected = selectedVariantIndex === idx;
                      const vPrice = v.offerPrice || v.price;
                      return (
                        <TouchableOpacity
                          key={`${v.weight}-${idx}`}
                          style={[styles.variantCard, isSelected && styles.variantCardActive]}
                          onPress={() => handleSelectVariant(idx)}
                          activeOpacity={0.8}
                        >
                          <Text style={[styles.variantWeight, isSelected && styles.variantTextActive]}>
                            {v.weight}
                          </Text>
                          <Text style={[styles.variantPrice, isSelected && styles.variantPriceActive]}>
                            ₹{vPrice}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                    {custom.length > 0 && (
                      <TouchableOpacity
                        style={[styles.variantCard, customIndex >= 0 && styles.variantCardActive]}
                        onPress={() => handleSelectVariant(Math.max(presets.length, selectedVariantIndex))}>
                        <Text style={[styles.variantWeight, customIndex >= 0 && styles.variantTextActive]}>
                          Custom weight
                        </Text>
                        <Text style={[styles.variantPrice, customIndex >= 0 && styles.variantPriceActive]}>
                          {customIndex >= 0 ? '₹' + currentPrice : '1.5–5 kg'}
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>
                  {customIndex >= 0 && (
                    <View style={styles.qtySection}>
                      <Text style={styles.qtyLabel}>Weight</Text>
                      <View style={styles.stepper}>
                        <TouchableOpacity accessibilityLabel="Decrease weight" hitSlop={6}
                          style={[styles.stepBtn, customIndex === 0 && styles.stepBtnDisabled]}
                          disabled={customIndex === 0} onPress={() => handleSelectVariant(selectedVariantIndex - 1)}>
                          <Ionicons name="remove" size={16} color={COLORS.primaryDark} />
                        </TouchableOpacity>
                        <Text style={styles.qtyLabel}>{currentVariant.weight}</Text>
                        <TouchableOpacity accessibilityLabel="Increase weight" hitSlop={6}
                          style={[styles.stepBtn, customIndex === custom.length - 1 && styles.stepBtnDisabled]}
                          disabled={customIndex === custom.length - 1} onPress={() => handleSelectVariant(selectedVariantIndex + 1)}>
                          <Ionicons name="add" size={16} color={COLORS.primaryDark} />
                        </TouchableOpacity>
                      </View>
                    </View>
                  )}
                </View>
              )}

              {/* Quantity Selector */}
              <View style={styles.qtySection}>
                <View>
                  <View style={styles.qtyTitleRow}>
                    <Text style={styles.qtyLabel}>Quantity</Text>
                    <View style={styles.maxBadge}>
                      <Text style={styles.maxBadgeText}>Max {maxQty}</Text>
                    </View>
                  </View>
                  {quantity === 0 ? (
                    <Text style={styles.deselectedText}>Cake Deselected</Text>
                  ) : (
                    <Text style={styles.itemTotalText}>
                      Total: ₹{totalPrice}
                      {quantity >= maxQty ? ' (Max limit)' : ''}
                    </Text>
                  )}
                </View>

                <View style={styles.stepper}>
                  <TouchableOpacity
                    style={[styles.stepBtn, quantity === 0 && styles.stepBtnDisabled]}
                    onPress={handleDecrease}
                    disabled={quantity === 0}
                  >
                    <Ionicons
                      name="remove"
                      size={16}
                      color={quantity === 0 ? COLORS.disabled : COLORS.primaryDark}
                    />
                  </TouchableOpacity>
                  <Text style={[styles.stepValue, quantity === 0 && { color: COLORS.danger }]}>
                    {quantity}
                  </Text>
                  <TouchableOpacity
                    style={[styles.stepBtn, quantity >= maxQty && styles.stepBtnDisabled]}
                    onPress={handleIncrease}
                    disabled={quantity >= maxQty}
                  >
                    <Ionicons
                      name="add"
                      size={16}
                      color={quantity >= maxQty ? COLORS.disabled : COLORS.primaryDark}
                    />
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          </ScrollView>

          {/* Footer CTA */}
          <View style={styles.footer}>
            {quantity === 0 ? (
              <View style={styles.disabledFooterBtn}>
                <Text style={styles.disabledFooterText}>
                  Cake Deselected • Select 1 to {maxQty} to Add
                </Text>
              </View>
            ) : (
              <TouchableOpacity
                style={styles.addBtn}
                onPress={handleConfirm}
                activeOpacity={0.85}
              >
                <View style={styles.addBtnLeft}>
                  <Ionicons name="bag-handle" size={18} color={COLORS.textWhite} />
                  <Text style={styles.addBtnText}>
                    {existingInCart ? `Update Cart (${quantity})` : `Add ${quantity} to Cart`}
                  </Text>
                </View>
                <Text style={styles.addBtnPrice}>₹{totalPrice}</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(26, 16, 43, 0.58)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '90%',
    overflow: 'hidden',
    paddingBottom: Platform.OS === 'ios' ? 20 : 8,
    ...SHADOWS.lg,
  },
  floatingCloseBtn: {
    position: 'absolute',
    top: 14,
    right: 14,
    zIndex: 20,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(26, 16, 43, 0.52)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroBox: {
    width: '100%',
    height: 220,
    backgroundColor: COLORS.primaryLight,
    position: 'relative',
  },
  heroImage: {
    width: '100%',
    height: '100%',
  },
  heroFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  heroFallbackIcon: {
    width: 72,
    height: 72,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.85)',
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  heroFallbackName: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.primaryDark,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  heroBadgesRow: {
    position: 'absolute',
    bottom: 12,
    left: 14,
    right: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  categoryBadge: {
    backgroundColor: 'rgba(62, 15, 141, 0.9)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  categoryBadgeText: {
    color: COLORS.textWhite,
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  offerBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.danger,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  offerBadgeText: {
    color: COLORS.textWhite,
    fontSize: 11,
    fontWeight: '800',
  },
  content: {
    padding: 18,
    gap: 14,
  },
  itemTitle: {
    fontFamily: FONTS.display,
    fontSize: 22,
    fontWeight: '700',
    color: COLORS.textPrimary,
    letterSpacing: -0.3,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 4,
  },
  currentPrice: {
    fontFamily: FONTS.display,
    fontSize: 22,
    fontWeight: '700',
    color: COLORS.primaryDark,
    fontVariant: ['tabular-nums'],
  },
  originalPrice: {
    fontSize: 14,
    color: COLORS.textLight,
    textDecorationLine: 'line-through',
  },
  inCartPill: {
    marginLeft: 'auto',
    backgroundColor: COLORS.successLight,
    borderWidth: 1,
    borderColor: COLORS.successBorder,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 12,
  },
  inCartText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.success,
  },
  descCard: {
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    borderRadius: 14,
    padding: 12,
  },
  descHeading: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.primaryDark,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 4,
  },
  descBody: {
    fontSize: 13,
    color: COLORS.textSecondary,
    lineHeight: 19,
  },
  variantsSection: {
    gap: 8,
  },
  variantsLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.textPrimary,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  variantsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  variantCard: {
    minWidth: '22%',
    flexGrow: 1,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
  },
  variantCardActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
    ...SHADOWS.sm,
  },
  variantWeight: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  variantPrice: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.primaryDark,
    marginTop: 2,
  },
  variantTextActive: {
    color: COLORS.textWhite,
    fontWeight: '800',
  },
  variantPriceActive: {
    color: COLORS.primaryLight,
    fontWeight: '800',
  },
  qtySection: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
  },
  qtyTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  qtyLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  maxBadge: {
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 5,
  },
  maxBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  itemTotalText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.primaryDark,
    marginTop: 3,
    fontVariant: ['tabular-nums'],
  },
  deselectedText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.danger,
    marginTop: 3,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 4,
    gap: 2,
  },
  stepBtn: {
    width: 34,
    height: 34,
    borderRadius: 8,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnDisabled: {
    backgroundColor: COLORS.surfaceAlt,
  },
  stepValue: {
    width: 36,
    textAlign: 'center',
    fontSize: 14,
    fontWeight: '900',
    color: COLORS.textPrimary,
  },
  footer: {
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
    backgroundColor: COLORS.surface,
  },
  disabledFooterBtn: {
    paddingVertical: 14,
    borderRadius: 16,
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
  },
  disabledFooterText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textLight,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.primary,
    paddingVertical: 14,
    paddingHorizontal: 18,
    borderRadius: 16,
    ...SHADOWS.md,
  },
  addBtnLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  addBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.textWhite,
  },
  addBtnPrice: {
    fontSize: 16,
    fontWeight: '900',
    color: COLORS.textWhite,
  },
});
