// src/components/KitchenRequestModal.jsx
import React, { useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS, SHADOWS } from '../theme/colors';
import { useApp } from '../context/AppContext';
import { useKeyboardVisible } from '../hooks/useKeyboardVisible';
import { resolveMediaUrl } from '../services/api';
import { BookingDateTimeModal } from './BookingDateTimeModal';

const MAX_DISPLAY_QTY = 99;

const formatDisplayDue = (dueStr) => {
  if (!dueStr) return '';
  const [datePart, ...timeParts] = String(dueStr).split(' ');
  const timePart = timeParts.join(' ');
  try {
    const [year, month, day] = datePart.split('-').map(Number);
    const d = new Date(year, month - 1, day);
    const weekday = d.toLocaleDateString('en-IN', { weekday: 'short' });
    const monthName = d.toLocaleDateString('en-IN', { month: 'short' });
    return `${weekday} ${day}-${monthName}${timePart ? ` • ${timePart}` : ''}`;
  } catch {
    return dueStr;
  }
};

const CakeRequestCard = ({
  item,
  categoryName,
  selectedLines,
  onAdd,
  onUpdateQuantity,
  getLiveCount,
  getBakingCount,
}) => {
  const hasVariants = Array.isArray(item.variants) && item.variants.length > 0;
  const [selectedVariantIndex, setSelectedVariantIndex] = useState(0);

  const currentVariant = hasVariants
    ? item.variants[selectedVariantIndex] || item.variants[0]
    : null;
  const weight = currentVariant ? currentVariant.weight : '';
  const lineId = weight ? `${item._id}_${weight}` : String(item._id);
  const existing = selectedLines.find((l) => l.id === lineId);

  const liveCount = getLiveCount(item._id, weight);
  const bakingCount = getBakingCount(item._id, weight);
  const imageUri = resolveMediaUrl(item.image || item.imageUrls?.[0]);

  return (
    <View style={styles.menuCard}>
      <View style={styles.menuThumbBox}>
        {imageUri ? (
          <Image source={{ uri: imageUri }} style={styles.menuThumbImg} resizeMode="cover" />
        ) : (
          <View style={styles.menuThumbFallback}>
            <Ionicons name="storefront-outline" size={26} color={COLORS.success} />
          </View>
        )}
      </View>

      <View style={styles.menuCardBody}>
        <View>
          <View style={styles.menuCardMetaRow}>
            {categoryName ? (
              <Text style={styles.menuCardCat} numberOfLines={1}>
                {categoryName}
              </Text>
            ) : null}
          </View>

          <Text style={styles.menuCardTitle} numberOfLines={2}>
            {item.name}
          </Text>

          <View style={styles.stockMetaRow}>
            <Text style={[styles.stockMetaText, liveCount > 0 && styles.stockMetaLive]}>
              {liveCount} live
            </Text>
            <Text style={styles.stockMetaDot}>•</Text>
            <Text style={[styles.stockMetaText, bakingCount > 0 && styles.stockMetaBaking]}>
              {bakingCount} making
            </Text>
          </View>

          {item.description ? (
            <Text style={styles.menuCardDesc} numberOfLines={2}>
              {item.description}
            </Text>
          ) : null}

          {hasVariants && (
            <View style={styles.variantChipsRow}>
              <Text style={styles.sizeLabel}>SIZE:</Text>
              {item.variants.map((v, idx) => {
                const isSelected = selectedVariantIndex === idx;
                const vLineId = `${item._id}_${v.weight}`;
                const vInList = selectedLines.find((l) => l.id === vLineId);
                return (
                  <TouchableOpacity
                    key={`${v.weight}-${idx}`}
                    style={[styles.variantChip, isSelected && styles.variantChipActive]}
                    onPress={() => setSelectedVariantIndex(idx)}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[
                        styles.variantChipText,
                        isSelected && styles.variantChipTextActive,
                      ]}
                    >
                      {v.weight}
                      {vInList ? ` (${vInList.quantity})` : ''}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        </View>

        <View style={styles.menuCardFooter}>
          <View style={styles.displayTagPill}>
            <Ionicons name="snow-outline" size={12} color={COLORS.success} />
            <Text style={styles.displayTagText}>{weight || 'Standard'}</Text>
          </View>

          {existing ? (
            <View style={styles.cardStepper}>
              <TouchableOpacity
                style={styles.cardStepBtn}
                onPress={() => onUpdateQuantity(lineId, -1)}
                accessibilityLabel={`Decrease ${item.name} quantity`}
              >
                <Ionicons name="remove" size={14} color={COLORS.success} />
              </TouchableOpacity>
              <Text style={styles.cardStepQty}>{existing.quantity}</Text>
              <TouchableOpacity
                style={[
                  styles.cardStepBtn,
                  existing.quantity >= MAX_DISPLAY_QTY && { opacity: 0.35 },
                ]}
                disabled={existing.quantity >= MAX_DISPLAY_QTY}
                onPress={() => onUpdateQuantity(lineId, 1)}
                accessibilityLabel={`Increase ${item.name} quantity`}
              >
                <Ionicons name="add" size={14} color={COLORS.success} />
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity
              style={styles.addBtn}
              onPress={() => onAdd(item, currentVariant)}
              activeOpacity={0.85}
              accessibilityLabel={`Add ${item.name}${weight ? ` ${weight}` : ''} to display request`}
            >
              <Ionicons name="add" size={15} color={COLORS.textWhite} />
              <Text style={styles.addBtnText}>ADD</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    </View>
  );
};

export const KitchenRequestModal = (props) =>
  props.visible ? <KitchenRequestForm {...props} /> : null;

const KitchenRequestForm = ({ visible, onClose, onSubmitBatch }) => {
  const { items, categories, stock, batches } = useApp();
  const keyboardVisible = useKeyboardVisible();

  const [step, setStep] = useState('menu'); // 'menu' | 'review'
  const [selectedCat, setSelectedCat] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedLines, setSelectedLines] = useState([]);
  const [due, setDue] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);

  const [sessionId] = useState(() => `disp-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  const completedLineIds = useRef(new Set());

  const sortedCategories = useMemo(
    () => [...categories].sort((a, b) => (a.position || 0) - (b.position || 0)),
    [categories]
  );

  const getLiveCount = (itemId, variant = '') => stock(itemId, variant, 'main');

  const getBakingCount = (itemId, variant = '') =>
    batches.reduce(
      (sum, b) =>
        !b.orderId && String(b.itemId) === String(itemId) && (b.variant || '') === (variant || '')
          ? sum + (b.pending || 0) + (b.cooking || 0)
          : sum,
      0
    );

  const categorySections = useMemo(() => {
    const activeCats =
      selectedCat === 'all'
        ? sortedCategories
        : sortedCategories.filter((c) => String(c._id) === String(selectedCat));

    return activeCats
      .map((cat, idx) => {
        const catItems = items.filter((item) => {
          if (String(item.categoryId) !== String(cat._id)) return false;
          if (searchTerm.trim()) {
            const q = searchTerm.toLowerCase();
            return (
              item.name.toLowerCase().includes(q) ||
              (item.description && item.description.toLowerCase().includes(q)) ||
              (Array.isArray(item.variants) &&
                item.variants.some((v) => String(v.weight || '').toLowerCase().includes(q)))
            );
          }
          return true;
        });
        return { category: cat, categoryIndex: idx, items: catItems };
      })
      .filter((sec) => sec.items.length > 0);
  }, [sortedCategories, items, selectedCat, searchTerm]);

  const totalCakes = useMemo(
    () => selectedLines.reduce((sum, line) => sum + line.quantity, 0),
    [selectedLines]
  );

  const addLine = (item, selectedVariant = null) => {
    const weight = selectedVariant ? selectedVariant.weight : '';
    const lineId = weight ? `${item._id}_${weight}` : String(item._id);
    setErrorMessage(null);
    setSelectedLines((prev) => {
      const existing = prev.find((l) => l.id === lineId);
      if (existing) {
        return prev.map((l) =>
          l.id === lineId ? { ...l, quantity: Math.min(MAX_DISPLAY_QTY, l.quantity + 1) } : l
        );
      }
      return [
        ...prev,
        {
          id: lineId,
          itemId: String(item._id),
          name: item.name,
          variant: weight,
          quantity: 1,
          image: item.image || item.imageUrls?.[0] || '',
        },
      ];
    });
  };

  const updateQuantity = (lineId, delta) => {
    setErrorMessage(null);
    setSelectedLines((prev) =>
      prev
        .map((line) => {
          if (line.id !== lineId) return line;
          const next = line.quantity + delta;
          if (next <= 0) return null;
          return { ...line, quantity: Math.min(MAX_DISPLAY_QTY, next) };
        })
        .filter(Boolean)
    );
  };

  const removeLine = (lineId) => {
    setErrorMessage(null);
    setSelectedLines((prev) => prev.filter((l) => l.id !== lineId));
  };

  const clearAll = () => {
    setErrorMessage(null);
    setSelectedLines([]);
  };

  const handleClose = () => {
    if (isSubmitting) return;
    onClose();
  };

  const handleSubmit = async () => {
    if (selectedLines.length === 0 || isSubmitting) return;
    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      const remaining = selectedLines.filter((l) => !completedLineIds.current.has(l.id));
      const result = await onSubmitBatch(remaining, due || null, sessionId, (savedId) => {
        completedLineIds.current.add(savedId);
      });
      if (result?.ok) {
        onClose();
      } else {
        setSelectedLines((prev) => prev.filter((l) => !completedLineIds.current.has(l.id)));
        setErrorMessage(
          result?.error || 'Some cakes could not be requested. Please retry.'
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={handleClose}>
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior="padding"
        enabled={Platform.OS !== 'web'}
      >
        <View style={styles.sheetContainer}>
          {/* Distinct Kitchen Display Header (Emerald theme vs Purple Order Modal) */}
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              {step === 'review' ? (
                <TouchableOpacity
                  style={styles.headerIconBtn}
                  onPress={() => setStep('menu')}
                  disabled={isSubmitting}
                  accessibilityLabel="Go back to cake list"
                >
                  <Ionicons name="arrow-back" size={18} color={COLORS.success} />
                </TouchableOpacity>
              ) : (
                <View style={styles.headerLogoBadge}>
                  <Ionicons name="storefront-outline" size={18} color={COLORS.textWhite} />
                </View>
              )}
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={styles.headerTitleRow}>
                  <Text style={styles.headerTitle} numberOfLines={1}>
                    {step === 'menu' ? 'Display Stock Request' : 'Review Kitchen Request'}
                  </Text>
                  <View style={styles.modeBadge}>
                    <Text style={styles.modeBadgeText}>KITCHEN</Text>
                  </View>
                </View>
                <Text style={styles.headerSubtitle} numberOfLines={1}>
                  No customer details needed • Straight to display chiller
                </Text>
              </View>
            </View>

            <View style={styles.headerRight}>
              {step === 'review' && totalCakes > 0 && !isSubmitting && (
                <TouchableOpacity style={styles.clearBtn} onPress={clearAll}>
                  <Text style={styles.clearBtnText}>Clear</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                style={styles.closeBtn}
                onPress={handleClose}
                disabled={isSubmitting}
                accessibilityLabel="Close display request modal"
              >
                <Ionicons name="close" size={20} color={COLORS.textSecondary} />
              </TouchableOpacity>
            </View>
          </View>

          {/* Subtle Differentiation Banner */}
          <View style={styles.infoBanner}>
            <Ionicons name="information-circle-outline" size={16} color={COLORS.success} />
            <Text style={styles.infoBannerText}>
              {step === 'menu'
                ? 'Search & add multiple cakes for the display counter — no order form required.'
                : 'These cakes will be sent straight to Kitchen Making for Main display stock.'}
            </Text>
          </View>

          {/* STEP 1: SEARCH & PICK MULTIPLE CAKES */}
          {step === 'menu' && (
            <View style={styles.stepWrapper}>
              <ScrollView
                style={styles.scrollBody}
                contentContainerStyle={[
                  styles.menuScrollContent,
                  totalCakes > 0 && { paddingBottom: 100 },
                ]}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
              >
                {/* Search Bar */}
                <View style={styles.searchBar}>
                  <Ionicons name="search" size={16} color={COLORS.textLight} />
                  <TextInput
                    style={styles.searchInput}
                    placeholder="Search cakes or weight (e.g. 1 kg)..."
                    placeholderTextColor={COLORS.textLight}
                    value={searchTerm}
                    onChangeText={setSearchTerm}
                  />
                  {searchTerm.length > 0 && (
                    <TouchableOpacity onPress={() => setSearchTerm('')}>
                      <Ionicons name="close-circle" size={16} color={COLORS.textLight} />
                    </TouchableOpacity>
                  )}
                </View>

                {/* Category Horizontal Filter Pills */}
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={styles.catScroll}
                  contentContainerStyle={styles.catScrollContent}
                >
                  <TouchableOpacity
                    style={[styles.catPill, selectedCat === 'all' && styles.catPillActive]}
                    onPress={() => setSelectedCat('all')}
                  >
                    <Text
                      style={[
                        styles.catPillText,
                        selectedCat === 'all' && styles.catPillTextActive,
                      ]}
                    >
                      All ({items.length})
                    </Text>
                  </TouchableOpacity>

                  {sortedCategories.map((cat, idx) => {
                    const count = items.filter(
                      (i) => String(i.categoryId) === String(cat._id)
                    ).length;
                    const isSelected = String(selectedCat) === String(cat._id);
                    return (
                      <TouchableOpacity
                        key={cat._id}
                        style={[styles.catPill, isSelected && styles.catPillActive]}
                        onPress={() => setSelectedCat(cat._id)}
                      >
                        <Text
                          style={[styles.catPillText, isSelected && styles.catPillTextActive]}
                        >
                          #{idx + 1} {cat.name} ({count})
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>

                {/* Section-Wise Cakes */}
                {categorySections.length === 0 ? (
                  <View style={styles.emptyCard}>
                    <View style={styles.emptyIconBox}>
                      <Ionicons name="storefront-outline" size={32} color={COLORS.success} />
                    </View>
                    <Text style={styles.emptyTitle}>No Cakes Found</Text>
                    <Text style={styles.emptySubtitle}>
                      {searchTerm
                        ? `No items matched "${searchTerm}". Try another search keyword.`
                        : 'No items available in this category.'}
                    </Text>
                  </View>
                ) : (
                  <View style={styles.sectionsList}>
                    {categorySections.map((sec) => (
                      <View key={sec.category._id} style={styles.categorySection}>
                        <View style={styles.sectionHeaderBanner}>
                          <View style={styles.sectionHeaderLeft}>
                            <View style={styles.sectionIndexBadge}>
                              <Text style={styles.sectionIndexText}>
                                #{sec.categoryIndex + 1}
                              </Text>
                            </View>
                            <Text style={styles.sectionName} numberOfLines={1}>
                              {sec.category.name}
                            </Text>
                          </View>
                          <View style={styles.sectionCountBadge}>
                            <Text style={styles.sectionCountText}>
                              {sec.items.length} {sec.items.length === 1 ? 'cake' : 'cakes'}
                            </Text>
                          </View>
                        </View>

                        <View style={styles.sectionItemsCol}>
                          {sec.items.map((item) => (
                            <CakeRequestCard
                              key={item._id}
                              item={item}
                              categoryName={sec.category.name}
                              selectedLines={selectedLines}
                              onAdd={addLine}
                              onUpdateQuantity={updateQuantity}
                              getLiveCount={getLiveCount}
                              getBakingCount={getBakingCount}
                            />
                          ))}
                        </View>
                      </View>
                    ))}
                  </View>
                )}
              </ScrollView>

              {/* Floating Bottom Review Bar */}
              {totalCakes > 0 && !keyboardVisible && (
                <View style={styles.floatingBarWrap}>
                  <TouchableOpacity
                    style={styles.floatingBar}
                    onPress={() => setStep('review')}
                    activeOpacity={0.9}
                  >
                    <View style={styles.floatingLeft}>
                      <View style={styles.floatingIcon}>
                        <Ionicons name="layers" size={20} color={COLORS.textWhite} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <View style={styles.floatingMetaRow}>
                          <Text style={styles.floatingCountText}>
                            {totalCakes} {totalCakes === 1 ? 'cake' : 'cakes'}
                          </Text>
                          <Text style={styles.floatingDot}>•</Text>
                          <Text style={styles.floatingLabelText}>Display Stock</Text>
                        </View>
                        <Text style={styles.floatingSummaryText} numberOfLines={1}>
                          {selectedLines
                            .map((l) => `${l.quantity}× ${l.name}${l.variant ? ` (${l.variant})` : ''}`)
                            .join(', ')}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.reviewPill}>
                      <Text style={styles.reviewPillText}>Review</Text>
                      <Ionicons name="chevron-forward" size={15} color={COLORS.success} />
                    </View>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          )}

          {/* STEP 2: COMPACT REVIEW & SEND TO KITCHEN (NO ORDER DETAILS) */}
          {step === 'review' && (
            <View style={styles.stepWrapper}>
              <ScrollView
                style={styles.scrollBody}
                contentContainerStyle={[
                  styles.cartScrollContent,
                  selectedLines.length > 0 && { paddingBottom: 112 },
                ]}
                showsVerticalScrollIndicator={false}
              >
                {selectedLines.length === 0 ? (
                  <View style={styles.emptyCard}>
                    <View style={styles.emptyIconBox}>
                      <Ionicons name="layers-outline" size={34} color={COLORS.success} />
                    </View>
                    <Text style={styles.emptyTitle}>No Cakes Selected</Text>
                    <Text style={styles.emptySubtitle}>
                      Add one or more cakes from the menu to send a display stock request to the kitchen.
                    </Text>
                    <TouchableOpacity
                      style={styles.exploreBtn}
                      onPress={() => setStep('menu')}
                    >
                      <Text style={styles.exploreBtnText}>Browse Cakes</Text>
                      <Ionicons name="chevron-forward" size={16} color={COLORS.textWhite} />
                    </TouchableOpacity>
                  </View>
                ) : (
                  <View style={styles.cartCardsStack}>
                    <View style={styles.whiteCard}>
                      <View style={styles.cartCardHeader}>
                        <Text style={styles.cartCardHeading}>
                          DISPLAY BATCHES ({selectedLines.length} {selectedLines.length === 1 ? 'TYPE' : 'TYPES'} • {totalCakes} {totalCakes === 1 ? 'CAKE' : 'CAKES'})
                        </Text>
                        <TouchableOpacity
                          style={styles.addMorePill}
                          onPress={() => setStep('menu')}
                          disabled={isSubmitting}
                        >
                          <Ionicons name="add" size={13} color={COLORS.success} />
                          <Text style={styles.addMoreText}>Add More</Text>
                        </TouchableOpacity>
                      </View>

                      {selectedLines.map((line, idx) => {
                        const imageUri = resolveMediaUrl(line.image);
                        return (
                          <View
                            key={line.id}
                            style={[
                              styles.cartRow,
                              idx < selectedLines.length - 1 && styles.cartRowDivider,
                            ]}
                          >
                            <View style={styles.cartThumbBox}>
                              {imageUri ? (
                                <Image
                                  source={{ uri: imageUri }}
                                  style={styles.cartThumbImg}
                                  resizeMode="cover"
                                />
                              ) : (
                                <View style={styles.cartThumbFallback}>
                                  <Ionicons
                                    name="storefront-outline"
                                    size={20}
                                    color={COLORS.success}
                                  />
                                </View>
                              )}
                            </View>

                            <View style={{ flex: 1, minWidth: 0 }}>
                              <View style={styles.cartNameRow}>
                                <Text style={styles.cartItemName} numberOfLines={1}>
                                  {line.name}
                                </Text>
                                {line.variant ? (
                                  <View style={styles.cartVariantPill}>
                                    <Text style={styles.cartVariantText}>{line.variant}</Text>
                                  </View>
                                ) : null}
                              </View>
                              <Text style={styles.cartItemMeta}>
                                {getLiveCount(line.itemId, line.variant)} live •{' '}
                                {getBakingCount(line.itemId, line.variant)} making
                              </Text>
                            </View>

                            <View style={styles.cardStepper}>
                              <TouchableOpacity
                                style={styles.cardStepBtn}
                                disabled={isSubmitting}
                                onPress={() => updateQuantity(line.id, -1)}
                              >
                                <Ionicons name="remove" size={14} color={COLORS.success} />
                              </TouchableOpacity>
                              <Text style={styles.cardStepQty}>{line.quantity}</Text>
                              <TouchableOpacity
                                style={[
                                  styles.cardStepBtn,
                                  line.quantity >= MAX_DISPLAY_QTY && { opacity: 0.35 },
                                ]}
                                disabled={isSubmitting || line.quantity >= MAX_DISPLAY_QTY}
                                onPress={() => updateQuantity(line.id, 1)}
                              >
                                <Ionicons name="add" size={14} color={COLORS.success} />
                              </TouchableOpacity>
                            </View>

                            <TouchableOpacity
                              style={styles.trashBtn}
                              disabled={isSubmitting}
                              onPress={() => removeLine(line.id)}
                              accessibilityLabel={`Remove ${line.name}`}
                            >
                              <Ionicons name="trash-outline" size={16} color={COLORS.textLight} />
                            </TouchableOpacity>
                          </View>
                        );
                      })}
                    </View>

                    {/* Optional Shared Completion Time */}
                    <View style={styles.dueCard}>
                      <TouchableOpacity
                        style={styles.dueTapRow}
                        onPress={() => setPickerOpen(true)}
                        disabled={isSubmitting}
                        activeOpacity={0.75}
                      >
                        <View style={styles.dueIconBox}>
                          <Ionicons name="time-outline" size={18} color={COLORS.success} />
                        </View>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={styles.dueLabel}>Target Completion Time (Optional)</Text>
                          <Text
                            style={[
                              styles.dueValue,
                              !due && { color: COLORS.textLight, fontWeight: '500' },
                            ]}
                            numberOfLines={1}
                          >
                            {due ? formatDisplayDue(due) : 'No deadline — finish when ready'}
                          </Text>
                        </View>
                        {due ? (
                          <TouchableOpacity
                            onPress={() => setDue('')}
                            hitSlop={10}
                            accessibilityLabel="Clear completion time"
                          >
                            <Ionicons name="close-circle" size={18} color={COLORS.textLight} />
                          </TouchableOpacity>
                        ) : (
                          <Ionicons name="chevron-forward" size={18} color={COLORS.textLight} />
                        )}
                      </TouchableOpacity>
                    </View>

                    {errorMessage && (
                      <View style={styles.errorBanner}>
                        <Ionicons name="alert-circle-outline" size={16} color={COLORS.danger} />
                        <Text style={styles.errorBannerText}>{errorMessage}</Text>
                      </View>
                    )}
                  </View>
                )}
              </ScrollView>

              {selectedLines.length > 0 && (
                <View style={styles.stickyBottomFooter}>
                  <TouchableOpacity
                    style={[styles.submitBar, isSubmitting && { opacity: 0.7 }]}
                    onPress={handleSubmit}
                    disabled={isSubmitting}
                    activeOpacity={0.9}
                  >
                    {isSubmitting ? (
                      <View style={styles.submitCenter}>
                        <ActivityIndicator size="small" color={COLORS.textWhite} />
                        <Text style={styles.submitText}>Sending to kitchen…</Text>
                      </View>
                    ) : (
                      <>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.submitSubLabel}>
                            NO CUSTOMER DETAILS • DISPLAY CHILLER
                          </Text>
                          <Text style={styles.submitText}>
                            Send {totalCakes} {totalCakes === 1 ? 'cake' : 'cakes'} to Kitchen
                          </Text>
                        </View>
                        <View style={styles.reviewPill}>
                          <Ionicons name="flame" size={15} color={COLORS.success} />
                          <Text style={styles.reviewPillText}>Send</Text>
                        </View>
                      </>
                    )}
                  </TouchableOpacity>
                </View>
              )}
            </View>
          )}
        </View>
      </KeyboardAvoidingView>

      <BookingDateTimeModal
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onConfirm={(date, time) => {
          setDue(`${date} ${time}`);
          setPickerOpen(false);
        }}
      />
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(18, 28, 24, 0.50)',
    justifyContent: 'flex-end',
  },
  sheetContainer: {
    width: '100%',
    backgroundColor: COLORS.background,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    height: '92%',
    maxHeight: '92%',
    flexShrink: 1,
    overflow: 'hidden',
    ...SHADOWS.lg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.surface,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.successBorder,
    ...SHADOWS.sm,
  },
  headerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 0,
  },
  headerIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: COLORS.successLight,
    borderWidth: 1,
    borderColor: COLORS.successBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerLogoBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: COLORS.success,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  headerTitle: {
    fontFamily: FONTS.display,
    fontSize: 17,
    fontWeight: '700',
    color: COLORS.textPrimary,
    letterSpacing: -0.2,
    flexShrink: 1,
  },
  modeBadge: {
    backgroundColor: COLORS.successLight,
    borderWidth: 1,
    borderColor: COLORS.successBorder,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  modeBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    color: COLORS.success,
    letterSpacing: 0.5,
  },
  headerSubtitle: {
    fontSize: 11,
    fontWeight: '500',
    color: COLORS.textSecondary,
    letterSpacing: 0.1,
    marginTop: 1,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  clearBtn: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: COLORS.dangerLight,
  },
  clearBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.danger,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: COLORS.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.successLight,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.successBorder,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  infoBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.success,
    lineHeight: 16,
  },
  stepWrapper: {
    flex: 1,
    position: 'relative',
  },
  scrollBody: {
    flex: 1,
  },
  menuScrollContent: {
    padding: 16,
    paddingBottom: 32,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 8,
    marginBottom: 12,
    ...SHADOWS.sm,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  catScroll: {
    marginBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
    paddingBottom: 10,
  },
  catScrollContent: {
    gap: 8,
  },
  catPill: {
    paddingHorizontal: 13,
    paddingVertical: 6,
    borderRadius: 18,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  catPillActive: {
    backgroundColor: COLORS.success,
    borderColor: COLORS.success,
  },
  catPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  catPillTextActive: {
    color: COLORS.textWhite,
  },
  sectionsList: {
    gap: 20,
  },
  categorySection: {
    gap: 10,
  },
  sectionHeaderBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.successLight,
    borderWidth: 1,
    borderColor: COLORS.successBorder,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 8,
  },
  sectionHeaderLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minWidth: 0,
  },
  sectionIndexBadge: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.successBorder,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  sectionIndexText: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.success,
  },
  sectionName: {
    flex: 1,
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  sectionCountBadge: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.successBorder,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 12,
  },
  sectionCountText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  sectionItemsCol: {
    gap: 10,
  },
  menuCard: {
    flexDirection: 'row',
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    gap: 12,
    ...SHADOWS.sm,
  },
  menuThumbBox: {
    width: 82,
    height: 82,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  menuThumbImg: {
    width: '100%',
    height: '100%',
  },
  menuThumbFallback: {
    flex: 1,
    backgroundColor: COLORS.successLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuCardBody: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'space-between',
  },
  menuCardMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 2,
  },
  menuCardCat: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  menuCardTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
    lineHeight: 18,
  },
  stockMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 3,
  },
  stockMetaText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textLight,
    fontVariant: ['tabular-nums'],
  },
  stockMetaLive: {
    color: COLORS.success,
  },
  stockMetaBaking: {
    color: COLORS.info,
  },
  stockMetaDot: {
    fontSize: 11,
    color: COLORS.textLight,
  },
  menuCardDesc: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 2,
    lineHeight: 15,
  },
  variantChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 5,
    marginTop: 6,
  },
  sizeLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.textLight,
    letterSpacing: 0.4,
  },
  variantChip: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: COLORS.successLight,
    borderWidth: 1,
    borderColor: COLORS.successBorder,
  },
  variantChipActive: {
    backgroundColor: COLORS.success,
    borderColor: COLORS.success,
  },
  variantChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.success,
  },
  variantChipTextActive: {
    color: COLORS.textWhite,
  },
  menuCardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
  },
  displayTagPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.successLight,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  displayTagText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.success,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: COLORS.success,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    ...SHADOWS.sm,
  },
  addBtnText: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.textWhite,
  },
  cardStepper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.successLight,
    borderWidth: 1,
    borderColor: COLORS.successBorder,
    borderRadius: 8,
  },
  cardStepBtn: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardStepQty: {
    width: 26,
    textAlign: 'center',
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.success,
    fontVariant: ['tabular-nums'],
  },
  floatingBarWrap: {
    position: 'absolute',
    left: 14,
    right: 14,
    bottom: Platform.OS === 'ios' ? 20 : 14,
  },
  floatingBar: {
    backgroundColor: COLORS.success,
    borderRadius: 16,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    ...SHADOWS.lg,
  },
  floatingLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 0,
  },
  floatingIcon: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  floatingMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  floatingCountText: {
    fontSize: 13,
    fontWeight: '900',
    color: COLORS.textWhite,
    fontVariant: ['tabular-nums'],
  },
  floatingDot: {
    color: COLORS.successBorder,
  },
  floatingLabelText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.successLight,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  floatingSummaryText: {
    fontSize: 11,
    color: COLORS.successLight,
    marginTop: 1,
  },
  reviewPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.surface,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
  },
  reviewPillText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.success,
  },
  emptyCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 20,
    padding: 28,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    marginTop: 12,
    ...SHADOWS.sm,
  },
  emptyIconBox: {
    width: 64,
    height: 64,
    borderRadius: 18,
    backgroundColor: COLORS.successLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  emptySubtitle: {
    fontSize: 12,
    color: COLORS.textLight,
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 17,
  },
  exploreBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.success,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 12,
    marginTop: 16,
  },
  exploreBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.textWhite,
  },
  cartScrollContent: {
    padding: 16,
    paddingBottom: 32,
  },
  cartCardsStack: {
    gap: 14,
  },
  whiteCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    ...SHADOWS.sm,
  },
  cartCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
    marginBottom: 6,
    gap: 8,
  },
  cartCardHeading: {
    flex: 1,
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.textSecondary,
    letterSpacing: 0.5,
  },
  addMorePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: COLORS.successLight,
    borderWidth: 1,
    borderColor: COLORS.successBorder,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 12,
  },
  addMoreText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.success,
  },
  cartRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    gap: 10,
  },
  cartRowDivider: {
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  cartThumbBox: {
    width: 48,
    height: 48,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  cartThumbImg: {
    width: '100%',
    height: '100%',
  },
  cartThumbFallback: {
    flex: 1,
    backgroundColor: COLORS.successLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cartNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  cartItemName: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  cartVariantPill: {
    backgroundColor: COLORS.successLight,
    borderWidth: 1,
    borderColor: COLORS.successBorder,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 5,
  },
  cartVariantText: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.success,
  },
  cartItemMeta: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textSecondary,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  trashBtn: {
    padding: 6,
  },
  dueCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 14,
    paddingVertical: 12,
    ...SHADOWS.sm,
  },
  dueTapRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  dueIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: COLORS.successLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dueLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textSecondary,
    marginBottom: 2,
  },
  dueValue: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.dangerLight,
    borderWidth: 1,
    borderColor: '#FCA5A5',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  errorBannerText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.danger,
    flex: 1,
  },
  stickyBottomFooter: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
    paddingHorizontal: 14,
    paddingVertical: 12,
    paddingBottom: Platform.OS === 'ios' ? 22 : 12,
    ...SHADOWS.md,
  },
  submitBar: {
    backgroundColor: COLORS.success,
    borderRadius: 16,
    paddingVertical: 13,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    ...SHADOWS.md,
  },
  submitCenter: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 4,
  },
  submitSubLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.successLight,
    letterSpacing: 0.4,
  },
  submitText: {
    fontSize: 15,
    fontWeight: '900',
    color: COLORS.textWhite,
    marginTop: 1,
  },
});
