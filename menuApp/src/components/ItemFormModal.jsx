// src/components/ItemFormModal.jsx
import React, { useState, useEffect, useRef } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Switch,
  Image,
  Platform,
  Alert,
  ActivityIndicator,
  Animated,
  PanResponder,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { COLORS, SHADOWS } from '../theme/colors';
import { useApp } from '../context/AppContext';
import { uploadImage, resolveMediaUrl } from '../services/api';

const showAlert = (title, message) => {
  if (Platform.OS === 'web') window.alert(message);
  else Alert.alert(title, message);
};

/**
 * Interactive sliding segmented switch supporting both tap and press-and-drag gestures
 * to shift between Individual Price and Cake Weight Variants.
 */
const PricingModeSlider = ({ mode, onChange }) => {
  const [trackWidth, setTrackWidth] = useState(0);
  const slideAnim = useRef(new Animated.Value(0)).current;
  const thumbWidthRef = useRef(0);
  const modeRef = useRef(mode);
  const startOffsetRef = useRef(0);
  const onChangeRef = useRef(onChange);

  modeRef.current = mode;
  onChangeRef.current = onChange;

  const thumbWidth = Math.max(0, (trackWidth - 8) / 2);
  thumbWidthRef.current = thumbWidth;

  useEffect(() => {
    if (thumbWidth <= 0) return;
    Animated.spring(slideAnim, {
      toValue: mode === 'variants' ? thumbWidth : 0,
      useNativeDriver: true,
      tension: 120,
      friction: 16,
    }).start();
  }, [mode, thumbWidth, slideAnim]);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, gs) =>
        Math.abs(gs.dx) > 6 && Math.abs(gs.dx) > Math.abs(gs.dy),
      onPanResponderGrant: () => {
        startOffsetRef.current = modeRef.current === 'variants' ? thumbWidthRef.current : 0;
      },
      onPanResponderMove: (_, gs) => {
        const maxOffset = thumbWidthRef.current;
        if (maxOffset <= 0) return;
        const clamped = Math.max(0, Math.min(maxOffset, startOffsetRef.current + gs.dx));
        slideAnim.setValue(clamped);
      },
      onPanResponderRelease: (_, gs) => {
        const maxOffset = thumbWidthRef.current;
        if (maxOffset <= 0) return;
        const finalOffset = Math.max(0, Math.min(maxOffset, startOffsetRef.current + gs.dx));
        const nextMode = finalOffset >= maxOffset / 2 ? 'variants' : 'single';
        if (nextMode !== modeRef.current) {
          onChangeRef.current(nextMode);
        } else {
          Animated.spring(slideAnim, {
            toValue: nextMode === 'variants' ? maxOffset : 0,
            useNativeDriver: true,
            tension: 120,
            friction: 16,
          }).start();
        }
      },
      onPanResponderTerminate: () => {
        const maxOffset = thumbWidthRef.current;
        Animated.spring(slideAnim, {
          toValue: modeRef.current === 'variants' ? maxOffset : 0,
          useNativeDriver: true,
        }).start();
      },
    })
  ).current;

  return (
    <View
      style={styles.sliderTrack}
      onLayout={(e) => setTrackWidth(e.nativeEvent.layout.width)}
      {...panResponder.panHandlers}
    >
      {thumbWidth > 0 && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.sliderThumb,
            {
              width: thumbWidth,
              transform: [{ translateX: slideAnim }],
            },
          ]}
        />
      )}

      <TouchableOpacity
        style={styles.sliderOption}
        activeOpacity={0.85}
        onPress={() => onChange('single')}
      >
        <Ionicons
          name="pricetag-outline"
          size={15}
          color={mode === 'single' ? COLORS.textWhite : COLORS.textSecondary}
        />
        <Text
          style={[
            styles.sliderOptionText,
            mode === 'single' && styles.sliderOptionTextActive,
          ]}
        >
          Individual Price
        </Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={styles.sliderOption}
        activeOpacity={0.85}
        onPress={() => onChange('variants')}
      >
        <Ionicons
          name="scale-outline"
          size={15}
          color={mode === 'variants' ? COLORS.textWhite : COLORS.textSecondary}
        />
        <Text
          style={[
            styles.sliderOptionText,
            mode === 'variants' && styles.sliderOptionTextActive,
          ]}
        >
          Weight Variants
        </Text>
      </TouchableOpacity>
    </View>
  );
};

const MAX_MENU_PHOTOS = 10;

export const ItemFormModal = ({ visible, onClose, initialItem = null }) => {
  const { categories, addItem, updateItem } = useApp();
  const insets = useSafeAreaInsets();
  const firstCategoryId = categories[0]?._id || '';

  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [description, setDescription] = useState('');
  const [pricingMode, setPricingMode] = useState('single'); // 'single' | 'variants'
  const [price, setPrice] = useState('');
  const [hasOffer, setHasOffer] = useState(false);
  const [offerPrice, setOfferPrice] = useState('');
  const [available, setAvailable] = useState(true);
  const [photos, setPhotos] = useState([]);
  const [photoUrl, setPhotoUrl] = useState('');
  const [variants, setVariants] = useState([]);
  const [isUploading, setIsUploading] = useState(false);

  // Dropdown & New Category State
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [isAddingNewCat, setIsAddingNewCat] = useState(false);
  const [newCatNameInput, setNewCatNameInput] = useState('');
  const [assignedNewCategoryName, setAssignedNewCategoryName] = useState(null);

  useEffect(() => {
    if (initialItem) {
      const hasExistingVariants =
        Array.isArray(initialItem.variants) && initialItem.variants.length > 0;
      setName(initialItem.name || '');
      setCategoryId(initialItem.categoryId || firstCategoryId);
      setDescription(initialItem.description || '');
      setPricingMode(hasExistingVariants ? 'variants' : 'single');
      setPrice(initialItem.price !== undefined ? String(initialItem.price) : '');
      setHasOffer(!hasExistingVariants && Boolean(initialItem.offer));
      setOfferPrice(
        !hasExistingVariants && initialItem.offerPrice ? String(initialItem.offerPrice) : ''
      );
      setAvailable(initialItem.available !== undefined ? initialItem.available : true);
      const savedPhotos = Array.isArray(initialItem.imageUrls) ? initialItem.imageUrls : [];
      setPhotos([...new Set([initialItem.image, ...savedPhotos].filter(Boolean))].slice(0, MAX_MENU_PHOTOS));
      setVariants(
        hasExistingVariants
          ? initialItem.variants.map((v) => ({
              weight: v.weight || '',
              price: v.price !== undefined ? String(v.price) : '',
            }))
          : []
      );
    } else {
      setName('');
      setCategoryId(firstCategoryId);
      setDescription('');
      setPricingMode('single');
      setPrice('');
      setHasOffer(false);
      setOfferPrice('');
      setAvailable(true);
      setPhotos([]);
      setVariants([]);
    }
    setIsDropdownOpen(false);
    setIsAddingNewCat(false);
    setNewCatNameInput('');
    setAssignedNewCategoryName(null);
    setPhotoUrl('');
  }, [initialItem, visible, firstCategoryId]);

  const handleAddPreset = (weight) => {
    if (variants.some((v) => v.weight.toLowerCase() === weight.toLowerCase())) return;
    setVariants((prev) => [...prev, { weight, price: '' }]);
  };

  const handleAddCustomVariant = () => {
    setVariants((prev) => [...prev, { weight: '', price: '' }]);
  };

  const handleUpdateVariant = (index, field, value) => {
    setVariants((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], [field]: value };
      return next;
    });
  };

  const handleRemoveVariant = (index) => {
    setVariants((prev) => prev.filter((_, i) => i !== index));
  };

  const sortedCategories = React.useMemo(() => {
    return [...categories].sort((a, b) => (a.position || 0) - (b.position || 0));
  }, [categories]);

  const appendPhotos = (uris) => {
    const combined = [...new Set([...photos, ...uris])];
    setPhotos(combined.slice(0, MAX_MENU_PHOTOS));
    if (combined.length > MAX_MENU_PHOTOS) {
      showAlert('Photo limit', 'Only the first 10 photos were kept.');
    }
  };

  const handlePickFromGallery = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: true,
        selectionLimit: MAX_MENU_PHOTOS - photos.length,
        quality: 0.8,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        appendPhotos(result.assets.map(({ uri }) => uri));
      }
    } catch (err) {
      showAlert('Could not open photo', err.message || 'Choose a JPEG or PNG photo.');
    }
  };

  const handleTakePhoto = async () => {
    try {
      const { status } = await ImagePicker.requestCameraPermissionsAsync();
      if (status !== 'granted') {
        showAlert(
          'Camera Permission Needed',
          'Camera permission is required to photograph your baked cake.'
        );
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        allowsEditing: true,
        aspect: [4, 3],
        quality: 0.8,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        appendPhotos([result.assets[0].uri]);
      }
    } catch (err) {
      showAlert('Could not take photo', err.message || 'Try taking the photo again.');
    }
  };

  const handleAssignNewCategory = () => {
    const trimmed = newCatNameInput.trim();
    if (!trimmed) {
      showAlert('Required', 'Please enter a category name.');
      return;
    }

    setAssignedNewCategoryName(trimmed);
    setCategoryId('');
    setIsAddingNewCat(false);
    setIsDropdownOpen(false);
    setNewCatNameInput('');
  };

  const handleClose = () => {
    if (isUploading) return;
    setAssignedNewCategoryName(null);
    onClose();
  };

  const handleSubmit = async () => {
    if (isUploading) return;
    if (!name.trim()) {
      showAlert('Missing Field', 'Please enter the cake / item name.');
      return;
    }

    if (!assignedNewCategoryName && !categoryId && categories.length === 0) {
      showAlert('Missing Category', 'Please create or select a category.');
      return;
    }

    let finalPrice = 0;
    let finalOffer = false;
    let finalOfferPrice = null;
    let cleanedVariants = [];

    if (pricingMode === 'single') {
      finalPrice = Number(price);
      if (!price.trim() || isNaN(finalPrice) || finalPrice <= 0) {
        showAlert('Invalid Price', 'Please enter a valid price greater than 0.');
        return;
      }

      if (hasOffer) {
        const parsedOffer = Number(offerPrice);
        if (!offerPrice.trim() || isNaN(parsedOffer) || parsedOffer <= 0) {
          showAlert('Invalid Offer Price', 'Please enter a valid offer price greater than 0.');
          return;
        }
        if (parsedOffer >= finalPrice) {
          showAlert(
            'Invalid Offer Price',
            'Offer price must be less than the regular price.'
          );
          return;
        }
        finalOffer = true;
        finalOfferPrice = parsedOffer;
      }
    } else {
      const hasIncompleteRow = variants.some((v) => {
        const hasWeight = Boolean(v.weight && v.weight.trim());
        const hasPrice = Boolean(v.price && String(v.price).trim());
        if (!hasWeight && !hasPrice) return false;
        return !hasWeight || isNaN(Number(v.price)) || Number(v.price) <= 0;
      });

      if (hasIncompleteRow) {
        showAlert(
          'Incomplete Variant',
          'Each weight variant must have both a weight label and a price greater than 0.'
        );
        return;
      }

      cleanedVariants = variants
        .filter((v) => v.weight && v.weight.trim() && Number(v.price) > 0)
        .map((v) => ({
          weight: v.weight.trim(),
          price: Number(v.price),
          offerPrice: null,
        }));

      if (cleanedVariants.length === 0) {
        showAlert(
          'Variants Required',
          'Please add at least one cake weight variant with a valid price, or slide to Individual Price.'
        );
        return;
      }

      finalPrice = Math.min(...cleanedVariants.map((v) => v.price));
      finalOffer = false;
      finalOfferPrice = null;
    }

    const pendingUrl = photoUrl.trim();
    const finalPhotos = [...new Set([...photos, ...(pendingUrl ? [pendingUrl] : [])])];
    if (finalPhotos.length > MAX_MENU_PHOTOS) {
      showAlert('Photo limit', 'A menu item can have up to 10 photos.');
      return;
    }
    setIsUploading(true);
    setPhotos(finalPhotos.slice());
    setPhotoUrl('');
    try {
      for (const [index, uri] of finalPhotos.entries()) {
        if (/^(file|content|blob|data|ph|assets-library):/i.test(uri)) {
          const uploaded = await uploadImage(uri);
          finalPhotos[index] = uploaded;
          setPhotos((current) => current.map((photo) => photo === uri ? uploaded : photo));
        }
      }
    } catch (err) {
      setIsUploading(false);
      showAlert('Could not upload image', err.message || 'Try uploading the remaining photos again.');
      return;
    }

    const payload = {
      name: name.trim(),
      categoryId: categoryId || firstCategoryId,
      description: description.trim(),
      price: finalPrice,
      offer: finalOffer,
      offerPrice: finalOfferPrice,
      variants: cleanedVariants,
      available,
      image: finalPhotos[0] || '',
      imageUrls: finalPhotos,
    };

    try {
      const saved = initialItem
        ? await updateItem(initialItem._id, payload, assignedNewCategoryName)
        : await addItem(payload, assignedNewCategoryName);
      if (!saved) {
        showAlert('Could not save item', 'Menu changes could not be saved. Please try again.');
        return;
      }
      const expected = [...new Set(finalPhotos)];
      if (expected.length > 1 && !expected.every((url, index) => saved.imageUrls?.[index] === url)) {
        showAlert('Gallery was not saved', 'Your server did not save the full gallery. Update the backend before retrying.');
        return;
      }
      handleClose();
    } finally {
      setIsUploading(false);
    }
  };

  const selectedCategoryObj = categories.find((c) => c._id === categoryId);
  const displayCategoryLabel = assignedNewCategoryName
    ? `${assignedNewCategoryName} (New)`
    : selectedCategoryObj
    ? selectedCategoryObj.name
    : 'Select a Category';

  const numericPrice = Number(price);
  const numericOffer = Number(offerPrice);
  const savingsAmount =
    hasOffer &&
    !isNaN(numericPrice) &&
    !isNaN(numericOffer) &&
    numericOffer > 0 &&
    numericOffer < numericPrice
      ? numericPrice - numericOffer
      : 0;
  const savingsPct =
    savingsAmount > 0 ? Math.round((savingsAmount / numericPrice) * 100) : 0;

  return (
    <Modal visible={visible} animationType="slide" transparent={true} onRequestClose={handleClose}>
      <View style={styles.overlay}>
        <View style={styles.sheetContainer}>
          {/* Modal Header */}
          <View style={styles.header}>
            <View>
              <Text style={styles.modalTitle}>
                {initialItem ? 'Edit Cake / Item' : 'Add New Cake'}
              </Text>
              <Text style={styles.modalSubtitle}>
                Syncs instantly with customer web menu
              </Text>
            </View>
            <TouchableOpacity style={styles.closeBtn} onPress={handleClose}>
              <Ionicons name="close" size={20} color={COLORS.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView
            style={styles.form}
            contentContainerStyle={styles.formContent}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {/* 1. ITEM DETAILS CATEGORY */}
            <View style={styles.sectionCard}>
              <View style={styles.sectionHeader}>
                <View style={styles.sectionIconBadge}>
                  <Ionicons name="document-text-outline" size={16} color={COLORS.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.sectionTitle}>Item Details</Text>
                  <Text style={styles.sectionSubtitle}>
                    Name, menu category, description & availability
                  </Text>
                </View>
              </View>

              {/* Item Name */}
              <Text style={[styles.inputLabel, { marginTop: 2 }]}>Item Name *</Text>
              <TextInput
                style={styles.textInput}
                placeholder="e.g. Belgian Truffle Chocolate Cake"
                placeholderTextColor={COLORS.textLight}
                value={name}
                onChangeText={setName}
              />

              {/* Category Dropdown */}
              <Text style={styles.inputLabel}>Category *</Text>
              <TouchableOpacity
                style={styles.dropdownHeader}
                activeOpacity={0.8}
                onPress={() => setIsDropdownOpen(!isDropdownOpen)}
              >
                <View style={styles.dropdownSelectedRow}>
                  <Ionicons name="pricetag-outline" size={16} color={COLORS.primaryDark} />
                  <Text style={styles.dropdownSelectedText}>{displayCategoryLabel}</Text>
                </View>
                <Ionicons
                  name={isDropdownOpen ? 'chevron-up' : 'chevron-down'}
                  size={18}
                  color={COLORS.textSecondary}
                />
              </TouchableOpacity>

              {isDropdownOpen && (
                <View style={styles.dropdownMenu}>
                  <ScrollView nestedScrollEnabled style={{ maxHeight: 180 }}>
                    {sortedCategories.map((cat) => {
                      const isSelected = !assignedNewCategoryName && categoryId === cat._id;
                      return (
                        <TouchableOpacity
                          key={cat._id}
                          style={[
                            styles.dropdownItem,
                            isSelected && styles.dropdownItemActive,
                          ]}
                          onPress={() => {
                            setCategoryId(cat._id);
                            setAssignedNewCategoryName(null);
                            setIsDropdownOpen(false);
                          }}
                        >
                          <Text
                            style={[
                              styles.dropdownItemText,
                              isSelected && styles.dropdownItemTextActive,
                            ]}
                          >
                            {cat.name}
                          </Text>
                          {isSelected && (
                            <Ionicons name="checkmark" size={16} color={COLORS.primary} />
                          )}
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>

                  {!isAddingNewCat ? (
                    <TouchableOpacity
                      style={styles.addCatRow}
                      onPress={() => setIsAddingNewCat(true)}
                    >
                      <Ionicons name="add-circle-outline" size={18} color={COLORS.primary} />
                      <Text style={styles.addCatRowText}>+ Add New Category</Text>
                    </TouchableOpacity>
                  ) : (
                    <View style={styles.newCatInputBox}>
                      <TextInput
                        style={styles.newCatInput}
                        placeholder="Enter new category name..."
                        placeholderTextColor={COLORS.textLight}
                        value={newCatNameInput}
                        onChangeText={setNewCatNameInput}
                        autoFocus
                      />
                      <View style={styles.newCatActions}>
                        <TouchableOpacity
                          style={styles.newCatCancelBtn}
                          onPress={() => {
                            setIsAddingNewCat(false);
                            setNewCatNameInput('');
                          }}
                        >
                          <Text style={styles.newCatCancelText}>Cancel</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.newCatConfirmBtn}
                          onPress={handleAssignNewCategory}
                        >
                          <Text style={styles.newCatConfirmText}>Assign to Item</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  )}
                </View>
              )}

              {/* Description */}
              <Text style={styles.inputLabel}>Description</Text>
              <TextInput
                style={[styles.textInput, styles.textArea]}
                placeholder="Flavor notes, sponge type, custom frosting info..."
                placeholderTextColor={COLORS.textLight}
                multiline
                numberOfLines={3}
                value={description}
                onChangeText={setDescription}
              />

              {/* Availability Toggle */}
              <View style={styles.availabilityRow}>
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <Text style={styles.switchTitle}>In Stock / Available</Text>
                  <Text style={styles.switchSubtitle}>Toggle off when sold out</Text>
                </View>
                <Switch
                  value={available}
                  onValueChange={setAvailable}
                  trackColor={{ false: COLORS.border, true: '#D1FAE5' }}
                  thumbColor={available ? COLORS.success : '#ccc'}
                />
              </View>
            </View>

            {/* 2. PRICING CATEGORY (EITHER INDIVIDUAL PRICE OR WEIGHT VARIANTS) */}
            <View style={styles.sectionCard}>
              <View style={styles.sectionHeader}>
                <View style={styles.sectionIconBadge}>
                  <Ionicons name="cash-outline" size={16} color={COLORS.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.sectionTitle}>Pricing</Text>
                  <Text style={styles.sectionSubtitle}>
                    Slide or tap to choose Individual Price or Weight Variants
                  </Text>
                </View>
              </View>

              {/* Interactive Sliding Mode Switch */}
              <PricingModeSlider mode={pricingMode} onChange={setPricingMode} />

              {pricingMode === 'single' ? (
                <View style={styles.pricingPanel}>
                  {/* Direct Price */}
                  <Text style={[styles.inputLabel, { marginTop: 0 }]}>Direct Price (₹) *</Text>
                  <TextInput
                    style={styles.textInput}
                    placeholder="e.g. 650"
                    placeholderTextColor={COLORS.textLight}
                    keyboardType="numeric"
                    value={price}
                    onChangeText={setPrice}
                  />

                  {/* Individual Offer Toggle */}
                  <View style={styles.offerSwitchBox}>
                    <View style={{ flex: 1, paddingRight: 10 }}>
                      <Text style={styles.switchTitle}>Enable Offer Price</Text>
                      <Text style={styles.switchSubtitle}>
                        Show discounted offer price for this individual item
                      </Text>
                    </View>
                    <Switch
                      value={hasOffer}
                      onValueChange={setHasOffer}
                      trackColor={{ false: COLORS.border, true: COLORS.primaryLight }}
                      thumbColor={hasOffer ? COLORS.primary : '#ccc'}
                    />
                  </View>

                  {/* Offer Price Input (only shown/active when offer is enabled) */}
                  {hasOffer && (
                    <View style={styles.offerPriceBox}>
                      <View style={styles.offerLabelRow}>
                        <Text style={[styles.inputLabel, { marginTop: 0, marginBottom: 0 }]}>
                          Offer Price (₹) *
                        </Text>
                        {savingsAmount > 0 && (
                          <View style={styles.savingsPill}>
                            <Text style={styles.savingsPillText}>
                              Save ₹{savingsAmount} ({savingsPct}% OFF)
                            </Text>
                          </View>
                        )}
                      </View>
                      <TextInput
                        style={[styles.textInput, styles.offerPriceInput]}
                        placeholder="e.g. 550"
                        placeholderTextColor={COLORS.textLight}
                        keyboardType="numeric"
                        value={offerPrice}
                        onChangeText={setOfferPrice}
                      />
                    </View>
                  )}
                </View>
              ) : (
                <View style={styles.pricingPanel}>
                  <View style={styles.variantsInfoNotice}>
                    <Ionicons
                      name="information-circle-outline"
                      size={15}
                      color={COLORS.primaryDark}
                    />
                    <Text style={styles.variantsInfoText}>
                      Offer pricing is only available for individual price items.
                    </Text>
                  </View>

                  {/* Preset weight chips */}
                  <View style={styles.presetButtonsRow}>
                    {['0.5 kg', '1 kg', '1.5 kg', '2 kg'].map((preset) => {
                      const isAdded = variants.some(
                        (v) => v.weight.toLowerCase() === preset.toLowerCase()
                      );
                      return (
                        <TouchableOpacity
                          key={preset}
                          style={[styles.presetChip, isAdded && styles.presetChipDisabled]}
                          onPress={() => !isAdded && handleAddPreset(preset)}
                          disabled={isAdded}
                          activeOpacity={0.7}
                        >
                          <Text
                            style={[
                              styles.presetChipText,
                              isAdded && styles.presetChipTextDisabled,
                            ]}
                          >
                            {isAdded ? `✓ ${preset}` : `+ ${preset}`}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                    <TouchableOpacity
                      style={styles.customVariantChip}
                      onPress={handleAddCustomVariant}
                      activeOpacity={0.7}
                    >
                      <Ionicons name="add" size={13} color={COLORS.primaryDark} />
                      <Text style={styles.customVariantChipText}>Custom</Text>
                    </TouchableOpacity>
                  </View>

                  {/* Variants List */}
                  {variants.length > 0 ? (
                    <View style={styles.variantsList}>
                      {variants.map((v, idx) => (
                        <View key={idx} style={styles.variantRow}>
                          <View style={{ flex: 1.2 }}>
                            <Text style={styles.variantFieldLabel}>Weight / Option *</Text>
                            <TextInput
                              style={styles.variantInput}
                              placeholder="e.g. 1 kg"
                              placeholderTextColor={COLORS.textLight}
                              value={v.weight}
                              onChangeText={(val) => handleUpdateVariant(idx, 'weight', val)}
                            />
                          </View>

                          <View style={{ flex: 1 }}>
                            <Text style={styles.variantFieldLabel}>Price (₹) *</Text>
                            <TextInput
                              style={styles.variantInput}
                              placeholder="₹ Price"
                              placeholderTextColor={COLORS.textLight}
                              keyboardType="numeric"
                              value={v.price}
                              onChangeText={(val) => handleUpdateVariant(idx, 'price', val)}
                            />
                          </View>

                          <TouchableOpacity
                            style={styles.deleteVariantBtn}
                            onPress={() => handleRemoveVariant(idx)}
                          >
                            <Ionicons name="trash-outline" size={16} color={COLORS.danger} />
                          </TouchableOpacity>
                        </View>
                      ))}
                    </View>
                  ) : (
                    <View style={styles.noVariantsBox}>
                      <Text style={styles.noVariantsText}>
                        Tap a preset weight above (0.5 kg, 1 kg, etc.) or + Custom to add sizes and prices.
                      </Text>
                    </View>
                  )}
                </View>
              )}
            </View>

            {/* 3. CAKE IMAGE UPLOAD CATEGORY (LAST SECTION) */}
            <View style={styles.sectionCard}>
              <View style={styles.sectionHeader}>
                <View style={styles.sectionIconBadge}>
                  <Ionicons name="image-outline" size={16} color={COLORS.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.sectionTitle}>Cake Photos</Text>
                  <Text style={styles.sectionSubtitle}>
                    The first photo is the menu cover · {photos.length} / {MAX_MENU_PHOTOS}
                  </Text>
                </View>
              </View>

              <View style={styles.uploadSection}>
                {photos.length ? (
                  <View style={styles.photoGrid}>
                    {photos.map((uri, index) => (
                      <View key={uri} style={styles.previewContainer}>
                        <Image source={{ uri: resolveMediaUrl(uri) }} style={styles.previewImage} resizeMode="cover" />
                        <TouchableOpacity
                          accessibilityRole="button"
                          accessibilityLabel={`Remove photo ${index + 1}`}
                          style={styles.removeImageBtn}
                          disabled={isUploading}
                          onPress={() => setPhotos((current) => current.filter((photo) => photo !== uri))}
                        >
                          <Ionicons name="trash" size={14} color={COLORS.textWhite} />
                        </TouchableOpacity>
                      </View>
                    ))}
                  </View>
                ) : (
                  <View style={styles.uploadEmptyState}>
                    <Ionicons name="images-outline" size={34} color={COLORS.textLight} />
                    <Text style={styles.uploadPrompt}>No image selected yet</Text>
                    <Text style={styles.uploadSubPrompt}>
                      Upload directly from your phone gallery or snap a photo
                    </Text>
                  </View>
                )}

                <View style={styles.uploadBtnRow}>
                  <TouchableOpacity
                    style={styles.uploadBtn}
                    onPress={handlePickFromGallery}
                    disabled={isUploading || photos.length >= MAX_MENU_PHOTOS}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="albums-outline" size={16} color={COLORS.primaryDark} />
                    <Text style={styles.uploadBtnText}>Add Photos</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.uploadBtn}
                    onPress={handleTakePhoto}
                    disabled={isUploading || photos.length >= MAX_MENU_PHOTOS}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="camera-outline" size={16} color={COLORS.primaryDark} />
                    <Text style={styles.uploadBtnText}>Take Photo</Text>
                  </TouchableOpacity>
                </View>

                <TextInput
                  style={[styles.textInput, { marginTop: 8, fontSize: 11, paddingVertical: 6 }]}
                  placeholder="Or paste online image URL"
                  placeholderTextColor={COLORS.textLight}
                  value={photoUrl}
                  onChangeText={setPhotoUrl}
                  editable={!isUploading && photos.length < MAX_MENU_PHOTOS}
                />
              </View>
            </View>
          </ScrollView>

          {/* Footer Save & Cancel Buttons */}
          <View
            style={[
              styles.footer,
              { paddingBottom: Math.max(insets.bottom + 8, 16) },
            ]}
          >
            <TouchableOpacity style={styles.cancelBtn} onPress={handleClose}>
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.saveBtn, isUploading && { opacity: 0.7 }]}
              onPress={handleSubmit}
              disabled={isUploading}
            >
              {isUploading ? (
                <>
                  <ActivityIndicator size="small" color={COLORS.textWhite} />
                  <Text style={styles.saveBtnText}>Uploading...</Text>
                </>
              ) : (
                <>
                  <Ionicons name="checkmark-circle" size={18} color={COLORS.textWhite} />
                  <Text style={styles.saveBtnText}>
                    {initialItem ? 'Update Item' : 'Add to Menu'}
                  </Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  sheetContainer: {
    backgroundColor: COLORS.background,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '92%',
    ...SHADOWS.lg,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  modalSubtitle: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: COLORS.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  form: {
    paddingHorizontal: 16,
  },
  formContent: {
    paddingTop: 14,
    paddingBottom: 20,
    gap: 14,
  },
  sectionCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    ...SHADOWS.sm,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  sectionIconBadge: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: COLORS.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  sectionSubtitle: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: 6,
    marginTop: 12,
  },
  textInput: {
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  textArea: {
    minHeight: 72,
    textAlignVertical: 'top',
  },
  dropdownHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  dropdownSelectedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dropdownSelectedText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  dropdownMenu: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    marginTop: 4,
    overflow: 'hidden',
    ...SHADOWS.md,
  },
  dropdownItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  dropdownItemActive: {
    backgroundColor: COLORS.primaryLight,
  },
  dropdownItemText: {
    fontSize: 13,
    color: COLORS.textPrimary,
    fontWeight: '600',
  },
  dropdownItemTextActive: {
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  addCatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: COLORS.primarySoft,
    gap: 8,
  },
  addCatRowText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primary,
  },
  newCatInputBox: {
    padding: 10,
    backgroundColor: COLORS.primaryLight,
    borderTopWidth: 1,
    borderTopColor: COLORS.primaryBorder,
  },
  newCatInput: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    color: COLORS.textPrimary,
    marginBottom: 8,
  },
  newCatActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  newCatCancelBtn: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 6,
    backgroundColor: COLORS.surfaceAlt,
  },
  newCatCancelText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  newCatConfirmBtn: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 6,
    backgroundColor: COLORS.primary,
  },
  newCatConfirmText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textWhite,
  },
  availabilityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
  },
  switchTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  switchSubtitle: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  sliderTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    padding: 4,
    position: 'relative',
    height: 46,
  },
  sliderThumb: {
    position: 'absolute',
    left: 4,
    top: 4,
    bottom: 4,
    backgroundColor: COLORS.primary,
    borderRadius: 9,
    ...SHADOWS.sm,
  },
  sliderOption: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: '100%',
    zIndex: 1,
  },
  sliderOptionText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  sliderOptionTextActive: {
    color: COLORS.textWhite,
    fontWeight: '800',
  },
  pricingPanel: {
    marginTop: 14,
  },
  offerSwitchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 12,
  },
  offerPriceBox: {
    marginTop: 10,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primaryBorderStrong,
    borderRadius: 12,
    padding: 12,
  },
  offerLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  offerPriceInput: {
    backgroundColor: COLORS.surface,
  },
  savingsPill: {
    backgroundColor: COLORS.primaryLight,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  savingsPillText: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  variantsInfoNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 12,
  },
  variantsInfoText: {
    flex: 1,
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.primaryDark,
  },
  presetButtonsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 10,
    alignItems: 'center',
  },
  presetChip: {
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: COLORS.primaryBorderStrong,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
  },
  presetChipDisabled: {
    backgroundColor: '#F3F4F6',
    borderColor: '#E5E7EB',
    opacity: 0.7,
  },
  presetChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  presetChipTextDisabled: {
    color: COLORS.textLight,
  },
  customVariantChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.primaryDark,
    borderStyle: 'dashed',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
    gap: 3,
  },
  customVariantChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  variantsList: {
    gap: 8,
  },
  variantRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    borderRadius: 10,
    padding: 8,
    gap: 8,
  },
  variantFieldLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.textSecondary,
    marginBottom: 3,
  },
  variantInput: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 6,
    fontSize: 12,
    color: COLORS.textPrimary,
  },
  deleteVariantBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 1,
  },
  noVariantsBox: {
    backgroundColor: COLORS.surfaceAlt,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: COLORS.border,
  },
  noVariantsText: {
    fontSize: 11,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  uploadSection: {
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    padding: 12,
  },
  photoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 10,
  },
  previewContainer: {
    width: 100,
    height: 100,
    borderRadius: 10,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: '#eee',
  },
  previewImage: {
    width: '100%',
    height: '100%',
  },
  removeImageBtn: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(220, 38, 38, 0.85)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  uploadEmptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 18,
  },
  uploadPrompt: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginTop: 6,
  },
  uploadSubPrompt: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 2,
    textAlign: 'center',
  },
  uploadBtnRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 6,
  },
  uploadBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    paddingVertical: 9,
    borderRadius: 8,
    gap: 6,
  },
  uploadBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  footer: {
    flexDirection: 'row',
    backgroundColor: COLORS.surface,
    paddingHorizontal: 20,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
    gap: 12,
  },
  cancelBtn: {
    flex: 0.35,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 13,
    borderRadius: 12,
    backgroundColor: COLORS.surfaceAlt,
  },
  cancelBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  saveBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 13,
    borderRadius: 12,
    backgroundColor: COLORS.primary,
    gap: 6,
    ...SHADOWS.sm,
  },
  saveBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textWhite,
  },
});
