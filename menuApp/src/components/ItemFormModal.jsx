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
  KeyboardAvoidingView,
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
import { useKeyboardVisible } from '../hooks/useKeyboardVisible';
import {
  createRecognitionCake,
  prepareImageUpload,
  resolveMediaUrl,
  segmentCakePhoto,
  uploadCakeReference,
  uploadMenuPhoto,
} from '../services/api';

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

const MAX_REFERENCE_PHOTOS = 10;

export const ItemFormModal = ({ visible, onClose, initialItem = null }) => {
  const { categories, addItem, updateItem } = useApp();
  const insets = useSafeAreaInsets();
  const keyboardVisible = useKeyboardVisible();
  const firstCategoryId = categories[0]?._id || '';

  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [description, setDescription] = useState('');
  const [pricingMode, setPricingMode] = useState('single'); // 'single' | 'variants'
  const [price, setPrice] = useState('');
  const [hasOffer, setHasOffer] = useState(false);
  const [offerPrice, setOfferPrice] = useState('');
  const [previews, setPreviews] = useState([]);
  const coverImage = previews[0] || '';
  const [photos, setPhotos] = useState([]);
  const [queuedPhotos, setQueuedPhotos] = useState([]);
  const [review, setReview] = useState(null);
  const approvedMasks = useRef(new Map());
  const savedItemId = useRef(null);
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
      const savedPhotos = Array.isArray(initialItem.imageUrls) ? initialItem.imageUrls : [];
      const cover = initialItem.image || savedPhotos[0] || '';
      setPreviews([...new Set([cover, ...(initialItem.previewImageUrls || [])].filter(Boolean))]);
      const references = initialItem.referenceImageUrls ?? [];
      setPhotos([...new Set(references.filter((url) => url && url !== cover))].slice(0, MAX_REFERENCE_PHOTOS));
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
      setPreviews([]);
      setPhotos([]);
      setVariants([]);
    }
    setIsDropdownOpen(false);
    setIsAddingNewCat(false);
    setNewCatNameInput('');
    setAssignedNewCategoryName(null);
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
    setQueuedPhotos([...new Set(uris)].slice(0, MAX_REFERENCE_PHOTOS - photos.length));
  };

  const maskNextPhoto = async (queue = queuedPhotos, candidate = 0) => {
    const [uri] = queue;
    setReview(null);
    if (!uri) return;
    setReview({ masking: true });
    try {
      const result = await segmentCakePhoto(await prepareImageUpload(uri));
      const masks = result.cakes ?? [];
      const index = masks.length ? candidate % masks.length : 0;
      setReview({
        crop: masks[index]?.crop,
        candidate: index,
        error: masks.length ? '' : 'No cake outline found.',
      });
    } catch (error) {
      setReview({ error: error.message || 'Could not mask the photo.' });
    }
  };

  const advancePhoto = () => {
    const remaining = queuedPhotos.slice(1);
    setQueuedPhotos(remaining);
    void maskNextPhoto(remaining);
  };

  const confirmPhoto = async () => {
    if (!review?.crop || isUploading) return;
    setIsUploading(true);
    try {
      const { url } = await uploadMenuPhoto(queuedPhotos[0], false);
      approvedMasks.current.set(url, review.crop);
      setPhotos((current) => [...new Set([...current, url])]);
      advancePhoto();
    } catch (error) {
      setReview({ ...review, error: error.message || 'Could not upload the photo.' });
    } finally {
      setIsUploading(false);
    }
  };

  const handlePickPreview = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.8,
      });
      if (result.canceled || !result.assets?.length) return;
      setIsUploading(true);
      const { url } = await uploadMenuPhoto(result.assets[0].uri, false);
      setPreviews(current => [...new Set([...current, url])]);
    } catch (error) {
      showAlert('Could not upload preview image', error.message || 'Try uploading the cover image again.');
    } finally {
      setIsUploading(false);
    }
  };

  const handlePickFromGallery = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: true,
        selectionLimit: MAX_REFERENCE_PHOTOS - photos.length,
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
    if (isUploading || review) return;
    setAssignedNewCategoryName(null);
    setQueuedPhotos([]);
    approvedMasks.current.clear();
    savedItemId.current = null;
    onClose();
  };

  const handleSubmit = async () => {
    if (isUploading || queuedPhotos.length) return;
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

    const finalPhotos = photos;
    setIsUploading(true);

    const payload = {
      name: name.trim(),
      categoryId: categoryId || firstCategoryId,
      description: description.trim(),
      price: finalPrice,
      offer: finalOffer,
      offerPrice: finalOfferPrice,
      variants: cleanedVariants,
      image: coverImage,
      previewImageUrls: previews,
      referenceImageUrls: finalPhotos,
    };

    try {
      const itemId = savedItemId.current || initialItem?._id;
      const saved = itemId
        ? await updateItem(itemId, payload, assignedNewCategoryName)
        : await addItem(payload, assignedNewCategoryName);
      if (!saved) {
        showAlert('Could not save item', 'Menu changes could not be saved. Please try again.');
        return;
      }
      savedItemId.current = saved._id;
      const savedPreviews = saved.previewImageUrls ?? (saved.image ? [saved.image] : []);
      if (saved.image !== coverImage || savedPreviews.length !== previews.length
        || !previews.every((url, index) => savedPreviews[index] === url)
        || !Array.isArray(saved.referenceImageUrls)
        || saved.referenceImageUrls.length !== finalPhotos.length
        || !finalPhotos.every((url, index) => saved.referenceImageUrls[index] === url)) {
        showAlert('Images could not be saved', 'The server did not save the preview and reference images separately.');
        return;
      }
      const references = finalPhotos.filter((url) => approvedMasks.current.has(url));
      if (references.length) {
        const kiloPrice = cleanedVariants.find(({ weight }) => /^1(?:\.0+)?\s*kg$/i.test(weight))?.price;
        const profile = await createRecognitionCake({
          menu_item_id: saved._id,
          name: payload.name,
          description: payload.description || payload.name,
          price_per_kg_paise: Math.round((kiloPrice ?? finalPrice) * 100),
        });
        for (const url of references) {
          await uploadCakeReference(profile.id, JSON.stringify({
            imageBase64: approvedMasks.current.get(url),
          }), true, url);
          approvedMasks.current.delete(url);
        }
      }
      savedItemId.current = null;
      onClose();
    } catch (error) {
      const saved = Boolean(savedItemId.current);
      showAlert(
        saved ? 'Item saved, mask upload failed' : 'Could not save item',
        error.message || 'Try saving again.',
      );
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

  const renderActionButtons = (inline = false) => (
    <View
      style={
        inline
          ? styles.inlineFooter
          : [styles.footer, { paddingBottom: Math.max(insets.bottom + 8, 16) }]
      }
    >
      <TouchableOpacity style={styles.cancelBtn} onPress={handleClose}>
        <Text style={styles.cancelBtnText}>Cancel</Text>
      </TouchableOpacity>
      <TouchableOpacity
        style={[styles.saveBtn, (isUploading || queuedPhotos.length > 0) && { opacity: 0.7 }]}
        onPress={handleSubmit}
        disabled={isUploading || queuedPhotos.length > 0}
      >
        {isUploading ? (
          <>
            <ActivityIndicator size="small" color={COLORS.textWhite} />
            <Text style={styles.saveBtnText}>Saving…</Text>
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
  );

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={handleClose}
    >
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior="padding"
        enabled={Platform.OS !== 'web'}
      >
        <View style={styles.sheetContainer}>
          {review ? (
            <View style={[styles.maskReview, { paddingBottom: Math.max(insets.bottom + 8, 20) }]}>
              <Text style={styles.modalTitle}>Review mask</Text>
              {review.masking ? (
                <ActivityIndicator accessibilityLabel="Masking photo" color={COLORS.primary} />
              ) : (
                <>
                  {review.crop && (
                    <Image
                      source={{ uri: `data:image/jpeg;base64,${review.crop}` }}
                      style={styles.maskPreview}
                      resizeMode="contain"
                      accessibilityLabel="Masked cake preview"
                    />
                  )}
                  {review.error ? <Text accessibilityRole="alert">{review.error}</Text> : null}
                  <View style={styles.uploadBtnRow}>
                    <TouchableOpacity style={styles.uploadBtn} accessibilityRole="button" disabled={isUploading || !review.crop} onPress={confirmPhoto}>
                      <Text style={styles.uploadBtnText}>{isUploading ? 'Uploading…' : 'Confirm'}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.uploadBtn} accessibilityRole="button" disabled={isUploading} onPress={() => maskNextPhoto(queuedPhotos, (review.candidate ?? -1) + 1)}>
                      <Text style={styles.uploadBtnText}>Remask</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.uploadBtn} accessibilityRole="button" disabled={isUploading} onPress={advancePhoto}>
                      <Text style={styles.uploadBtnText}>Remove</Text>
                    </TouchableOpacity>
                  </View>
                </>
              )}
            </View>
          ) : (
          <>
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

            <View style={styles.sectionCard}>
              <View style={styles.sectionHeader}>
                <View style={styles.sectionIconBadge}>
                  <Ionicons name="image-outline" size={16} color={COLORS.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.sectionTitle}>Preview Images</Text>
                  <Text style={styles.sectionSubtitle}>The first photo is the cover. Menu previews slide every 3 seconds.</Text>
                </View>
              </View>
              <View style={styles.uploadSection}>
                <View style={styles.photoGrid}>
                  {previews.map((url, index) => (
                    <View key={url}>
                      <Text style={styles.photoLabel}>{index === 0 ? 'Cover' : `Preview ${index + 1}`}</Text>
                      <View style={styles.previewContainer}>
                        <Image source={{ uri: resolveMediaUrl(url) }} style={styles.previewImage} resizeMode="cover" accessibilityLabel={`Menu preview ${index + 1}`} />
                        <TouchableOpacity
                          accessibilityRole="button"
                          accessibilityLabel={`Remove preview ${index + 1}`}
                          style={styles.removeImageBtn}
                          onPress={() => setPreviews(current => current.filter(photo => photo !== url))}
                          disabled={isUploading}
                        >
                          <Ionicons name="trash" size={14} color={COLORS.textWhite} />
                        </TouchableOpacity>
                      </View>
                    </View>
                  ))}
                </View>
                {previews.length < 10 && (
                  <TouchableOpacity style={styles.uploadBtn} accessibilityRole="button" disabled={isUploading} onPress={handlePickPreview}>
                    <Text style={styles.uploadBtnText}>{coverImage ? 'Add Preview Photo' : 'Upload Cover'}</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
            <View style={styles.sectionCard}>
              <View style={styles.sectionHeader}>
                <View style={styles.sectionIconBadge}>
                  <Ionicons name="image-outline" size={16} color={COLORS.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.sectionTitle}>Recognition Reference Images</Text>
                  <Text style={styles.sectionSubtitle}>
                    Used for cake search · {photos.length} / {MAX_REFERENCE_PHOTOS}
                  </Text>
                </View>
              </View>

              <View style={styles.uploadSection}>
                {photos.length ? (
                  <View style={styles.photoGrid}>
                    {photos.map((uri, index) => (
                      <View key={uri}>
                        <Text style={styles.photoLabel}>{`Photo ${index + 1}`}</Text>
                        <View style={styles.previewContainer}>
                          <Image source={{ uri: resolveMediaUrl(uri) }} style={styles.previewImage} resizeMode="cover" accessibilityLabel={`Original reference image ${index + 1}`} />
                          <TouchableOpacity
                            accessibilityRole="button"
                            accessibilityLabel={`Remove photo ${index + 1}`}
                            style={styles.removeImageBtn}
                            disabled={isUploading}
                            onPress={() => {
                              approvedMasks.current.delete(uri);
                              setPhotos((current) => current.filter((photo) => photo !== uri));
                            }}
                          >
                            <Ionicons name="trash" size={14} color={COLORS.textWhite} />
                          </TouchableOpacity>
                        </View>
                      </View>
                    ))}
                  </View>
                ) : queuedPhotos.length ? null : (
                  <View style={styles.uploadEmptyState}>
                    <Ionicons name="images-outline" size={34} color={COLORS.textLight} />
                    <Text style={styles.uploadPrompt}>No image selected yet</Text>
                    <Text style={styles.uploadSubPrompt}>
                      Upload directly from your phone gallery or snap a photo
                    </Text>
                  </View>
                )}

                {queuedPhotos.length ? (
                  <>
                    <View style={styles.photoGrid}>
                      {queuedPhotos.map((uri) => (
                        <View key={uri} style={styles.previewContainer}>
                          <Image source={{ uri }} style={styles.previewImage} resizeMode="cover" />
                        </View>
                      ))}
                    </View>
                    <TouchableOpacity style={styles.uploadBtn} accessibilityRole="button" onPress={() => void maskNextPhoto()}>
                      <Text style={styles.uploadBtnText}>Upload</Text>
                    </TouchableOpacity>
                  </>
                ) : (
                  <View style={styles.uploadBtnRow}>
                    <TouchableOpacity
                      style={styles.uploadBtn}
                      onPress={handlePickFromGallery}
                      disabled={isUploading || photos.length >= MAX_REFERENCE_PHOTOS}
                      activeOpacity={0.8}
                    >
                      <Ionicons name="albums-outline" size={16} color={COLORS.primaryDark} />
                      <Text style={styles.uploadBtnText}>Add Reference Photos</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.uploadBtn}
                      onPress={handleTakePhoto}
                      disabled={isUploading || photos.length >= MAX_REFERENCE_PHOTOS}
                      activeOpacity={0.8}
                    >
                      <Ionicons name="camera-outline" size={16} color={COLORS.primaryDark} />
                      <Text style={styles.uploadBtnText}>Take Photo</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            </View>
            {keyboardVisible && renderActionButtons(true)}
          </ScrollView>

          {/* Footer Save & Cancel Buttons (pinned only when keyboard is closed) */}
          {!keyboardVisible && renderActionButtons(false)}
          </>
          )}
        </View>
      </KeyboardAvoidingView>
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
    width: '100%',
    backgroundColor: COLORS.background,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '92%',
    flexShrink: 1,
    overflow: 'hidden',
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
    flexShrink: 1,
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
  maskReview: { padding: 20, gap: 14 },
  maskPreview: { width: '100%', height: 240 },
  photoLabel: { fontSize: 11, fontWeight: '600', color: COLORS.textSecondary, marginBottom: 4 },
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
  inlineFooter: {
    flexDirection: 'row',
    paddingTop: 6,
    paddingBottom: 12,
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
