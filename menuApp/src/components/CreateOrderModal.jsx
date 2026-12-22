import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { DeliverySlider } from './DeliverySlider';
import { Bill, quote } from './Billing';
import { orderReference, pickupDay } from '../productionBoard';
// src/components/CreateOrderModal.jsx
import React, { useState, useMemo } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Image,
  KeyboardAvoidingView,
  Alert,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS, FONTS, SHADOWS } from '../theme/colors';
import { useApp } from '../context/AppContext';
import { useKeyboardVisible } from '../hooks/useKeyboardVisible';
import { resolveMediaUrl, transferStock } from '../services/api';
import { OrderItemDetailModal } from './OrderItemDetailModal';
import { BookingDateTimeModal } from './BookingDateTimeModal';
import { CountryCodePicker } from './CountryCodePicker';
import {
  DEFAULT_COUNTRY,
  formatInternationalPhone,
  getPhoneValidationError,
  isValidPhoneForCountry,
  parsePhoneNumber,
  sanitizePhoneDigits,
} from '../utils/phone';

const formatDisplayDate = (dateStr) => {
  if (!dateStr) return '';
  try {
    const [year, month, day] = dateStr.split('-').map(Number);
    const d = new Date(year, month - 1, day);
    const weekday = d.toLocaleDateString('en-IN', { weekday: 'short' });
    const monthName = d.toLocaleDateString('en-IN', { month: 'short' });
    return `${weekday} ${day}-${monthName}`;
  } catch {
    return dateStr;
  }
};

const MenuItemCard = ({
  item,
  categoryName,
  cart,
  onAdd,
  onUpdateQuantity,
  takeaway,
  stock, onOpenDetail,
}) => {

  const hasVariants = Array.isArray(item.variants) && item.variants.length > 0;
  const [selectedVariantIndex, setSelectedVariantIndex] = useState(0);

  const currentVariant = hasVariants ? item.variants[selectedVariantIndex] || item.variants[0] : null;
  const cartItemId = currentVariant ? `${item._id}_${currentVariant.weight}` : String(item._id);
  const cartItem = cart.find((c) => c.id === cartItemId);

  const hasSingleOffer = !hasVariants && Boolean(item.offer) && Boolean(item.offerPrice);
  const displayPrice = currentVariant
    ? Number(currentVariant.offerPrice || currentVariant.price)
    : Number(hasSingleOffer ? item.offerPrice : item.price);
  const originalPrice = hasSingleOffer ? Number(item.price) : null;

  const imageUri = resolveMediaUrl(item.image);
  const maxQty = takeaway ? Math.min(5, stock(item._id, currentVariant?.weight || '')) : cartItem ? Math.max(5, cartItem.quantity) : 5;

  return (
    <TouchableOpacity
      style={styles.menuCard}
      activeOpacity={0.85}
      onPress={() => onOpenDetail(item)}
    >
      {/* Thumbnail */}
      <View style={styles.menuThumbBox}>
        {imageUri ? (
          <Image
            source={{ uri: imageUri }}
            style={styles.menuThumbImg}
            resizeMode="cover"
          />
        ) : (
          <View style={styles.menuThumbFallback}>
            <Ionicons name="gift" size={28} color={COLORS.primary} />
          </View>
        )}

      </View>

      {/* Info */}
      <View style={styles.menuCardBody}>
        <View>
          <View style={styles.menuCardMetaRow}>
            {categoryName ? (
              <Text style={styles.menuCardCat} numberOfLines={1}>
                {categoryName}
              </Text>
            ) : null}
            {originalPrice ? (
              <View style={styles.offerPill}>
                <Text style={styles.offerPillText}>OFFER</Text>
              </View>
            ) : null}
          </View>

          <Text style={styles.menuCardTitle} numberOfLines={2}>
            {item.name}
          </Text>

          <Text style={{ color: COLORS.primary, fontWeight: '600' }}>
            {stock(item._id, currentVariant?.weight || '')} available for Takeaway
          </Text>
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
                return (
                  <TouchableOpacity
                    key={`${v.weight}-${idx}`}
                    style={[styles.variantChip, isSelected && styles.variantChipActive]}
                    onPress={(e) => {
                      e.stopPropagation?.();
                      setSelectedVariantIndex(idx);
                    }}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[
                        styles.variantChipText,
                        isSelected && styles.variantChipTextActive,
                      ]}
                    >
                      {v.weight}
                    </Text>
                  </TouchableOpacity>
                );
              })}
              {item.customWeights?.length > 0 && (
                <TouchableOpacity style={styles.variantChip} onPress={event => {
                  event.stopPropagation();
                  onOpenDetail({ ...item, startCustom: true });
                }}>
                  <Text style={styles.variantChipText}>Custom weight</Text>
                </TouchableOpacity>
              )}
            </View>
          )}
        </View>

        <View style={styles.menuCardFooter}>
          <View style={styles.priceGroup}>
            <Text style={styles.menuCardPrice}>₹{displayPrice}</Text>
            {originalPrice ? (
              <Text style={styles.menuCardOrigPrice}>₹{originalPrice}</Text>
            ) : null}
          </View>

          {cartItem ? (
            <View style={styles.cardStepper}>
              <TouchableOpacity
                style={styles.cardStepBtn}
                onPress={(e) => {
                  e.stopPropagation?.();
                  onUpdateQuantity(cartItemId, -1);
                }}
              >
                <Ionicons name="remove" size={14} color={COLORS.primaryDark} />
              </TouchableOpacity>
              <Text style={styles.cardStepQty}>{cartItem.quantity}</Text>
              <TouchableOpacity
                style={[styles.cardStepBtn, cartItem.quantity >= maxQty && { opacity: 0.35 }]}
                disabled={cartItem.quantity >= maxQty}
                onPress={(e) => {
                  e.stopPropagation?.();
                  if (cartItem.quantity < maxQty) onUpdateQuantity(cartItemId, 1);
                }}
              >
                <Ionicons name="add" size={14} color={COLORS.primaryDark} />
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity
              style={styles.addBtn}
              onPress={(e) => {
                e.stopPropagation?.();
                onAdd(item, currentVariant);
              }}
              activeOpacity={0.85}
            >
              <Ionicons name="add" size={15} color={COLORS.textWhite} />
              <Text style={styles.addBtnText}>ADD</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    </TouchableOpacity>
  );
};

export const CreateOrderModal = props => props.visible
  ? <OrderForm key={props.editingOrder?._id || 'new'} {...props} />
  : null;

function CustomCakeForm({ onAdd }) {
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [kg, setKg] = useState('');
  const [error, setError] = useState('');
  const add = () => {
    if (!name.trim()) return setError('Enter a cake name.');
    if (!/^\d*(?:\.\d{1,2})?$/.test(price) || !(Number(price) > 0 && Number(price) < 1e9)) {
      return setError('Enter a positive price with up to two decimal places.');
    }
    if (!/^\d*(?:\.\d{1,3})?$/.test(kg) || !(Number(kg) > 0 && Number(kg) <= 5)) {
      return setError('Enter a positive weight up to 5 kg with up to three decimal places.');
    }
    onAdd({ name: name.trim(), price: Number(price), kg: Number(kg) });
  };
  return (
    <ScrollView style={styles.scrollBody} contentContainerStyle={styles.menuScrollContent}
      keyboardShouldPersistTaps="handled">
      <Text style={styles.emptySubtitle}>For scheduled pickup only. The kitchen will bake this cake for the order.</Text>
      {[
        ['Cake name', name, setName, 'Chocolate rose'],
        ['Price per cake (₹)', price, setPrice, '1200'],
        ['Weight (kg)', kg, setKg, '1.5'],
      ].map(([label, value, change, hint], index) => (
        <View key={label} style={{ marginTop: 18, gap: 6 }}>
          <Text style={[styles.sectionName, { flex: 0 }]}>{label}</Text>
          <TextInput accessibilityLabel={label} value={value} placeholder={hint}
            placeholderTextColor={COLORS.textLight} maxLength={index ? 14 : 100}
            keyboardType={index ? 'decimal-pad' : 'default'}
            onChangeText={text => { change(index ? text.replace(',', '.') : text); setError(''); }}
            style={[styles.searchBar, { color: COLORS.textPrimary, minHeight: 48 }]} />
        </View>
      ))}
      {!!error && <Text accessibilityRole="alert" style={{ color: COLORS.danger }}>{error}</Text>}
      <TouchableOpacity onPress={add} style={[styles.primaryPillBtn, { marginTop: 16 }]}>
        <Text style={styles.primaryPillBtnText}>Add custom cake to cart</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const OrderForm = ({ visible, onClose, editingOrder = null }) => {
  const { currentUser, items, shop, stock: lookupStock, batches, categories, createNewOrder, updateOrderDetails, refreshBoard } = useApp();
  const insets = useSafeAreaInsets();
  const keyboardVisible = useKeyboardVisible();
  const isEditing = Boolean(editingOrder);
  const [location] = useState(() => isEditing ? editingOrder.location || 'main' : shop);
  const otherShop = location === 'main' ? 'new' : 'main';
  const thisShopLabel = location === 'new' ? 'New' : 'Main';
  const otherShopLabel = otherShop === 'new' ? 'New' : 'Main';
  const stock = useMemo(() => (id, variant) => lookupStock(id, variant, location), [lookupStock, location]);
  const otherStock = useMemo(() => (id, variant) => lookupStock(id, variant, otherShop), [lookupStock, otherShop]);
  const [stockOverrideReason, setStockOverrideReason] = useState('');
  const [transferringKey, setTransferringKey] = useState('');

  const orderDate = editingOrder?.date?.trim() || '';
  const orderTime = editingOrder?.time?.trim() || '';
  const immediate = (!orderDate || orderDate.toLowerCase() === 'today') &&
    (!orderTime || orderTime.toLowerCase().startsWith('asap'));
  const scheduled = isEditing && !immediate;
  const initialDate = scheduled ? pickupDay(editingOrder) : '';
  const [step, setStep] = useState(isEditing ? 'checkout' : 'menu'); // 'menu' | 'cart' | 'checkout'
  const [selectedCat, setSelectedCat] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedDetailItem, setSelectedDetailItem] = useState(null);

  const [cart, setCart] = useState(() => {
      return (editingOrder?.items || []).map((line) => {
        const catalogItem = items.find((it) => String(it._id) === String(line.itemId));
        const variantWeight = line.variant || '';
        const id = variantWeight ? `${line.itemId}_${variantWeight}` : String(line.itemId);
        return {
          id,
          originalItemId: String(line.itemId),
          custom: line.custom,
          name: line.name || catalogItem?.name || 'Cake',
          variant: variantWeight,
          price: Number(line.price || 0),
          quantity: Math.max(1, Number(line.qty) || 1),
          image: catalogItem?.image || '',
        };
      });
  });
  const initialPrimaryPhone = parsePhoneNumber(editingOrder?.phone || '');
  const initialAdditionalPhone = parsePhoneNumber(editingOrder?.additionalPhone || '');
  const [name, setName] = useState(editingOrder?.customerName || editingOrder?.name || '');
  const [primaryCountry, setPrimaryCountry] = useState(initialPrimaryPhone.country);
  const [phone, setPhone] = useState(initialPrimaryPhone.digits);
  const [showAdditionalPhone, setShowAdditionalPhone] = useState(
    Boolean(editingOrder?.additionalPhone && String(editingOrder.additionalPhone).trim())
  );
  const [additionalCountry, setAdditionalCountry] = useState(initialAdditionalPhone.country);
  const [additionalPhone, setAdditionalPhone] = useState(initialAdditionalPhone.digits);
  const [countryPickerTarget, setCountryPickerTarget] = useState(null); // null | 'primary' | 'additional'
  const [choices, setChoices] = useState({});
  const [warning, setWarning] = useState('');
  React.useEffect(() => {
    if (!warning) return;
    const timer = setTimeout(() => setWarning(''), 4000);
    return () => clearTimeout(timer);
  }, [warning]);
  const [explicitDirect, setExplicitDirect] = useState(false);
  const [pickupMode, setPickupMode] = useState(scheduled ? 'schedule' : isEditing ? 'now' : ''); // '' | 'now' | 'schedule'
  const [selectedDate, setSelectedDate] = useState(initialDate);
  const [preservedDateLabel, setPreservedDateLabel] = useState(scheduled && !initialDate ? orderDate || 'Today' : '');
  const [selectedTime, setSelectedTime] = useState(scheduled ? orderTime || '04:00 PM' : '');
  const [dateTimeModalOpen, setDateTimeModalOpen] = useState(false);
  const [notes, setNotes] = useState(editingOrder?.notes || '');

  const [requestId] = useState(() => Date.now() + '-' + Math.random().toString(36).slice(2));
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [validationError, setValidationError] = useState(null);
  const [errorMessage, setErrorMessage] = useState(null);

  const sortedCategories = useMemo(() => {
    return [...categories].sort((a, b) => (a.position || 0) - (b.position || 0));
  }, [categories]);

  const takeaway = pickupMode === 'now' && !isEditing;
  const bakingCount = line => batches.reduce((sum, b) =>
    !b.orderId && b.itemId === line.originalItemId && (b.variant || '') === (line.variant || '')
      ? sum + b.pending + b.cooking : sum, 0);
  const canReuse = line => stock(line.originalItemId, line.variant || '') + bakingCount(line) > 0;
  const checked = line => canReuse(line) && (choices[line.id] ?? (!isEditing && !notes.trim()));
  const shortTakeawayLines = useMemo(
    () => cart.filter(line => !line.custom && line.quantity > stock(line.originalItemId, line.variant || '')),
    [cart, stock]
  );
  const hasTakeawayShortfall = !isEditing && shortTakeawayLines.length > 0;
  const canTakeAway = (allowOverride = false) => {
    const customLines = cart.filter(line => line.custom);
    if (customLines.length) {
      setWarning('Choose scheduled pickup for custom cakes.');
      return false;
    }
    const unavailable = cart.filter(line => {
      const variant = line.variant || '';
      const ownStock = isEditing ? batches.reduce((count, batch) => {
        if (batch.itemId !== line.originalItemId || (batch.variant || '') !== variant) return count;
        return count + (batch.reserved?.[editingOrder._id] || 0) + (batch.sold?.[editingOrder._id] || 0);
      }, 0) : 0;
      return line.quantity > stock(line.originalItemId, variant) + ownStock;
    });
    if (unavailable.length && !allowOverride) {
      const names = unavailable.map(line => [line.name, line.variant].filter(Boolean).join(' '));
      setWarning('Not enough live stock for takeaway — ' + names.join(', '));
      return false;
    }
    setWarning('');
    return true;
  };
  const transferFromOther = async (line, deficit) => {
    if (transferringKey) return;
    const variant = line.variant || '';
    const candidates = batches
      .filter(b => (b.location || 'main') === otherShop && b.itemId === line.originalItemId && (b.variant || '') === variant && b.available > 0)
      .sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
    let left = deficit;
    const itemsToMove = [];
    for (const b of candidates) {
      const take = Math.min(left, b.available);
      if (take > 0) {
        itemsToMove.push({ batchId: b._id, revision: b.revision, qty: take });
        left -= take;
      }
      if (!left) break;
    }
    if (!itemsToMove.length || left > 0) {
      setValidationError(`Not enough available stock in ${otherShopLabel} chiller.`);
      return;
    }
    setTransferringKey(line.id);
    setValidationError(null);
    setErrorMessage(null);
    try {
      await transferStock(otherShop, itemsToMove);
      await refreshBoard();
      setStockOverrideReason('');
      setWarning('');
    } catch (err) {
      setValidationError(err.message || `Could not transfer from ${otherShopLabel}.`);
      await refreshBoard();
    } finally {
      setTransferringKey('');
    }
  };

  const categorySections = useMemo(() => {
    const menu = items.flatMap(item => {
      const custom = item.customWeights || [];
      if (!takeaway) {
        if (!custom.length) return [item];
        const variants = item.variants.filter(v => !custom.some(c => c.weight === v.weight));
        return [{ ...item, variants }];
      }
      if (!item.variants?.length) return stock(item._id, '') ? [item] : [];
      const variants = [...item.variants.filter(v => !custom.some(c => c.weight === v.weight)), ...custom]
        .filter(v => stock(item._id, v.weight) > 0);
      return variants.length ? [{ ...item, variants, customWeights: [] }] : [];
    });
    const activeCats =
      selectedCat === 'all'
        ? sortedCategories
        : sortedCategories.filter((c) => String(c._id) === String(selectedCat));

    return activeCats
      .map((cat, idx) => {
        const catItems = menu.filter((item) => {
          if (String(item.categoryId) !== String(cat._id)) return false;
          if (searchTerm.trim()) {
            const q = searchTerm.toLowerCase();
            return (
              item.name.toLowerCase().includes(q) ||
              (item.description && item.description.toLowerCase().includes(q))
            );
          }
          return true;
        });
        return { category: cat, categoryIndex: idx, items: catItems };
      })
      .filter((sec) => sec.items.length > 0);
  }, [sortedCategories, items, selectedCat, searchTerm, stock, takeaway]);

  const cartTotal = useMemo(
    () => cart.reduce((sum, item) => sum + Math.round(item.price * 100) * item.quantity, 0) / 100,
    [cart]
  );
  const [discount, setDiscount] = useState(editingOrder?.discount || null);
  const [payment, setPayment] = useState(null);
  const autoCashRef = React.useRef(false);
  const updatePayment = (nextPayment) => {
    autoCashRef.current = false;
    setPayment(nextPayment);
  };
  const bill = quote(cartTotal, discount, payment?.amount ?? editingOrder?.amountPaid);
  const amountLabel = payment || editingOrder?.amountPaid
    ? bill.due < 0 ? 'Refund ₹' + -bill.due : bill.due ? '₹' + bill.due + ' due' : 'Paid'
    : '₹' + bill.total;
  const cartCount = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity, 0),
    [cart]
  );

  const addToCart = (item, selectedVariant = null, quantity = 1) => {
    const qty = Math.max(1, Number(quantity) || 1);
    const variantWeight = selectedVariant ? selectedVariant.weight : '';
    const hasSingleOffer = !selectedVariant && Boolean(item.offer) && Boolean(item.offerPrice);
    const unitPrice = selectedVariant
      ? Number(selectedVariant.offerPrice || selectedVariant.price)
      : Number(hasSingleOffer ? item.offerPrice : item.price);
    const cartItemId = selectedVariant ? `${item._id}_${selectedVariant.weight}` : String(item._id);

    setCart((prev) => {
      const existing = prev.find((i) => i.id === cartItemId);
      if (existing) {
        const maxAllowed = Math.max(5, existing.quantity);
        return prev.map((i) =>
          i.id === cartItemId ? { ...i, quantity: Math.min(maxAllowed, i.quantity + qty) } : i
        );
      }
      return [
        ...prev,
        {
          id: cartItemId,
          originalItemId: String(item._id),
          name: item.name,
          variant: variantWeight,
          price: unitPrice,
          quantity: Math.min(5, qty),
          image: item.image || '',
        },
      ];
    });
  };

  const setItemQuantity = (item, selectedVariant = null, exactQty = 1) => {
    const variantWeight = selectedVariant ? selectedVariant.weight : '';
    const hasSingleOffer = !selectedVariant && Boolean(item.offer) && Boolean(item.offerPrice);
    const unitPrice = selectedVariant
      ? Number(selectedVariant.offerPrice || selectedVariant.price)
      : Number(hasSingleOffer ? item.offerPrice : item.price);
    const cartItemId = selectedVariant ? `${item._id}_${selectedVariant.weight}` : String(item._id);

    setCart((prev) => {
      if (exactQty <= 0) {
        return prev.filter((i) => i.id !== cartItemId);
      }
      const existing = prev.find((i) => i.id === cartItemId);
      const maxAllowed = existing ? Math.max(5, existing.quantity) : 5;
      const clampedQty = Math.min(maxAllowed, exactQty);
      if (existing) {
        return prev.map((i) =>
          i.id === cartItemId ? { ...i, quantity: clampedQty } : i
        );
      }
      return [
        ...prev,
        {
          id: cartItemId,
          originalItemId: String(item._id),
          name: item.name,
          variant: variantWeight,
          price: unitPrice,
          quantity: clampedQty,
          image: item.image || '',
        },
      ];
    });
  };

  const updateQuantity = (cartItemId, delta) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.id === cartItemId) {
            const nextQty = item.quantity + delta;
            if (nextQty <= 0) return null;
            const maxAllowed = takeaway ? Math.min(5, stock(item.originalItemId, item.variant || '')) : Math.max(5, item.quantity);
            return { ...item, quantity: Math.min(maxAllowed, nextQty) };
          }
          return item;
        })
        .filter(Boolean)
    );
  };

  const removeFromCart = (cartItemId) => {
    setCart((prev) => prev.filter((i) => i.id !== cartItemId));
  };

  const clearCart = () => {
    setCart([]);
  };

  const handleModeSelect = (mode) => {
    if (validationError) setValidationError(null);
    if (mode === 'now') {
      if (!canTakeAway(!isEditing)) return;
      setExplicitDirect(true);
      setPickupMode('now');
      setSelectedDate('');
      setPreservedDateLabel('');
      setSelectedTime('');
      if (!isEditing && !payment && bill.total > 0) {
        autoCashRef.current = true;
        setPayment({
          type: 'payment',
          amount: bill.total,
          method: 'cash',
          note: '',
          id: Date.now() + '-' + Math.random().toString(36).slice(2),
        });
      }
      return;
    }
    setDateTimeModalOpen(true);
  };

  const handleModalConfirm = (dateStr, timeStr) => {
    setPickupMode('schedule');
    setSelectedDate(dateStr);
    setPreservedDateLabel('');
    setSelectedTime(timeStr);
    if (autoCashRef.current) {
      autoCashRef.current = false;
      setPayment(null);
    }
    setValidationError(null);
    setDateTimeModalOpen(false);
  };

  const directSale = pickupMode === 'now' &&
    (!isEditing || explicitDirect || editingOrder.pickupType === 'direct' || editingOrder.time !== 'ASAP');

  const handleSubmitOrder = async () => {
    if (cart.length === 0) {
      setValidationError('Your cart is empty. Please add cakes to place an order.');
      return;
    }
    if (!name.trim()) {
      setValidationError('Please enter customer name.');
      return;
    }
    if (!phone.trim() || !isValidPhoneForCountry(phone, primaryCountry)) {
      setValidationError(getPhoneValidationError(primaryCountry, 'phone number'));
      return;
    }
    if (showAdditionalPhone && additionalPhone.trim() && !isValidPhoneForCountry(additionalPhone, additionalCountry)) {
      setValidationError(getPhoneValidationError(additionalCountry, 'additional phone number'));
      return;
    }
    if (!pickupMode) {
      setValidationError('Please choose a pickup type for pickup.');
      return;
    }
    if (pickupMode === 'schedule' && ((!selectedDate && !preservedDateLabel) || !selectedTime)) {
      setValidationError('Please select pickup date and time.');
      return;
    }

    if (pickupMode === 'now' && !canTakeAway(!isEditing)) return;
    if (pickupMode === 'now' && hasTakeawayShortfall && !stockOverrideReason) {
      setValidationError(`Transfer from ${otherShopLabel} or choose a reason to sell without stock.`);
      return;
    }
    if (bill.total < 0 || (payment && bill.due < 0)) {
      setValidationError('Adjust the discount or payment to fit the order total.');
      return;
    }
    if (directSale && bill.due > 0 && (!isEditing || editingOrder.payments)) {
      const message = '₹' + bill.due + ' will remain due. Deliver without collecting the full payment?';
      const confirmed = Platform.OS === 'web' ? window.confirm(message)
        : await new Promise(resolve => Alert.alert('Payment pending', message, [
          { text: 'Back to bill', style: 'cancel', onPress: () => resolve(false) },
          { text: 'Deliver on credit', onPress: () => resolve(true) },
        ]));
      if (!confirmed) return;
    }
    setIsSubmitting(true);
    setValidationError(null);
    setErrorMessage(null);

    try {
      const resolvedDate =
        pickupMode === 'now'
          ? 'Today'
          : selectedDate
          ? selectedDate
          : preservedDateLabel || 'Today';
      const resolvedTime = pickupMode === 'now' ? 'ASAP' : selectedTime;

      const payload = {
        name: name.trim(),
        phone: formatInternationalPhone(primaryCountry, phone),
        additionalPhone:
          showAdditionalPhone && additionalPhone.trim()
            ? formatInternationalPhone(additionalCountry, additionalPhone)
            : '',
        requestId, discount, payment, location,
        ...(pickupMode === 'now' && hasTakeawayShortfall && stockOverrideReason ? { stockOverride: stockOverrideReason } : {}),
        pickupType: pickupMode === 'schedule' ? 'scheduled' : directSale ? 'direct' : 'pickup',
        ...(isEditing && { useStock: cart.some(checked) }),
        date: resolvedDate,
        time: resolvedTime,
        table: editingOrder?.table || 'Takeaway',
        notes: notes.trim(),
        items: cart.map((i) => ({
          itemId: i.originalItemId,
          ...(i.custom && { custom: true, kg: i.kg }),
          name: i.name,
          variant: i.variant || '',
          qty: i.quantity,
          useExisting: pickupMode === 'now' || checked(i),
          price: i.price,
        })),
      };

      if (isEditing) {
        await updateOrderDetails(editingOrder._id, payload);
      } else {
        await createNewOrder(payload);
      }
      onClose();
    } catch (err) {
      setErrorMessage(err.message || 'Could not save order. Please try again.');
      setIsSubmitting(false);
    }
  };

  const hasScheduledSlot =
    pickupMode === 'schedule' && Boolean((selectedDate || preservedDateLabel) && selectedTime);
  const pickupActive = pickupMode === 'now' || hasScheduledSlot;
  const pickupDisplay =
    pickupMode === 'now'
      ? 'Takeaway'
      : hasScheduledSlot
      ? `${selectedDate ? formatDisplayDate(selectedDate) : preservedDateLabel} • ${selectedTime}`
      : '';

  const headerTitle =
    step === 'menu'
      ? isEditing
        ? 'Edit Order Menu'
        : 'Lavino Cake Studio'
      : step === 'custom' ? 'Custom cake'
      : step === 'cart'
      ? 'Your Cake Cart'
      : isEditing
      ? `Edit ${orderReference(editingOrder)}`
      : 'Checkout';

  const headerSubtitle =
    step === 'menu'
      ? 'Cherupuzha • Cake Studio & Kitchen'
      : step === 'cart'
      ? 'Lavino Cake Studio • Cherupuzha'
      : 'Lavino Cake Studio • Pickup Order';

  const handleBack = () => {
    if (step === 'checkout') setStep('cart');
    else if (step === 'cart' || step === 'custom') setStep('menu');
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={step === 'custom' ? handleBack : onClose}>
      <GestureHandlerRootView style={{ flex: 1 }}>
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior="padding"
        enabled={Platform.OS !== 'web'}
      >
        <View style={[styles.sheetContainer, { marginTop: Math.max(insets.top + 12, 32) }]}>
          {!!warning && <Text accessibilityRole="alert" style={{ backgroundColor: '#b42318', color: 'white', padding: 14, borderRadius: 12 }}>{warning}</Text>}
          {/* Header matching webMenu AppHeader */}
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              {step !== 'menu' ? (
                <TouchableOpacity
                  style={styles.headerIconBtn}
                  onPress={handleBack}
                  accessibilityLabel="Go back"
                >
                  <Ionicons name="arrow-back" size={18} color={COLORS.primaryDark} />
                </TouchableOpacity>
              ) : (
                <View style={styles.headerLogoBadge}>
                  <Ionicons name="gift" size={18} color={COLORS.textWhite} />
                </View>
              )}
              <View style={{ flex: 1 }}>
                <Text style={styles.headerTitle} numberOfLines={1}>
                  {headerTitle}
                </Text>
                <Text style={styles.headerSubtitle} numberOfLines={1}>
                  {headerSubtitle}
                </Text>
              </View>
            </View>

            <View style={styles.headerRight}>
              {step === 'cart' && cartCount > 0 && (
                <TouchableOpacity style={styles.clearCartBtn} onPress={clearCart}>
                  <Text style={styles.clearCartText}>Clear Cart</Text>
                </TouchableOpacity>
              )}
              {step === 'checkout' && (
                <View style={styles.headerPricePill}>
                  <Text style={styles.headerPriceText}>₹{bill.total}</Text>
                </View>
              )}
              <TouchableOpacity style={styles.closeBtn} onPress={onClose} accessibilityLabel="Close">
                <Ionicons name="close" size={20} color={COLORS.textSecondary} />
              </TouchableOpacity>
            </View>
          </View>

          <Text style={{ textAlign: 'center', color: COLORS.primaryDark, paddingVertical: 5 }}>
            Shop · {location === 'new' ? 'New' : 'Main'}
          </Text>
          {/* Edit Mode Quick Step Switcher */}
          {isEditing && (
            <View style={styles.editStepBar}>
              {[
                { key: 'menu', label: '1. Menu' },
                { key: 'cart', label: `2. Cart (${cartCount})` },
                { key: 'checkout', label: '3. Details' },
              ].map((s) => {
                const active = step === s.key;
                return (
                  <TouchableOpacity
                    key={s.key}
                    style={[styles.editStepPill, active && styles.editStepPillActive]}
                    onPress={() => setStep(s.key)}
                  >
                    <Text style={[styles.editStepText, active && styles.editStepTextActive]}>
                      {s.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}

          {step === 'custom' && (
            <CustomCakeForm onAdd={cake => {
              const id = 'custom-' + Date.now() + '-' + Math.random().toString(36).slice(2);
              setCart(prev => [...prev, { ...cake, id, custom: true, quantity: 1, variant: cake.kg + ' kg' }]);
              setStep('cart');
            }} />
          )}

          {/* STEP 1: MENU BROWSING */}
          {step === 'menu' && (
            <View style={styles.stepWrapper}>
              <ScrollView
                style={styles.scrollBody}
                contentContainerStyle={[
                  styles.menuScrollContent,
                  cartCount > 0 && { paddingBottom: 100 },
                ]}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
              >
                {/* Search Bar */}
                <View style={styles.searchBar}>
                  <Ionicons name="search" size={16} color={COLORS.textLight} />
                  <TextInput
                    style={styles.searchInput}
                    placeholder="Search cakes, pastries, desserts..."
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
                      style={[styles.catPillText, selectedCat === 'all' && styles.catPillTextActive]}
                    >
                      All ({items.length})
                    </Text>
                  </TouchableOpacity>

                  {sortedCategories.map((cat, idx) => {
                    const count = items.filter((i) => String(i.categoryId) === String(cat._id)).length;
                    const isSelected = String(selectedCat) === String(cat._id);
                    return (
                      <TouchableOpacity
                        key={cat._id}
                        style={[styles.catPill, isSelected && styles.catPillActive]}
                        onPress={() => setSelectedCat(cat._id)}
                      >
                        <Text style={[styles.catPillText, isSelected && styles.catPillTextActive]}>
                          #{idx + 1} {cat.name} ({count})
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>

                {/* Section-Wise Menu Items */}
                {categorySections.length === 0 ? (
                  <View style={styles.emptyCard}>
                    <View style={styles.emptyIconBox}>
                      <Ionicons name="gift-outline" size={32} color={COLORS.primary} />
                    </View>
                    <Text style={styles.emptyTitle}>{takeaway ? 'No live cakes found' : 'No Bakes Found'}</Text>
                    {takeaway && (
                      <TouchableOpacity onPress={() => handleModeSelect('schedule')}>
                        <Text style={styles.editItemsLink}>Switch to Scheduled Pickup</Text>
                      </TouchableOpacity>
                    )}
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
                              <Text style={styles.sectionIndexText}>#{sec.categoryIndex + 1}</Text>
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
                            <MenuItemCard stock={stock} takeaway={takeaway}
                              key={item._id}
                              item={item}
                              categoryName={sec.category.name}
                              cart={cart}
                              onAdd={addToCart}
                              onUpdateQuantity={updateQuantity}
                              onOpenDetail={setSelectedDetailItem}
                            />
                          ))}
                        </View>
                      </View>
                    ))}
                  </View>
                )}
                {pickupMode !== 'now' && (
                  <TouchableOpacity accessibilityRole="button" onPress={() => setStep('custom')}
                    style={[styles.searchBar, { marginTop: 16, paddingVertical: 16 }]}>
                    <Ionicons name="add-circle-outline" size={24} color={COLORS.primary} />
                    <Text style={[styles.editItemsLink, { flex: 1 }]}>Custom cake</Text>
                    <Ionicons name="chevron-forward" size={18} color={COLORS.textSecondary} />
                  </TouchableOpacity>
                )}
              </ScrollView>

              {/* Floating Bottom View Cart Bar matching webMenu */}
              {cartCount > 0 && !keyboardVisible && (
                <View style={styles.floatingBarWrap}>
                  <TouchableOpacity
                    style={styles.floatingCartBar}
                    onPress={() => setStep('cart')}
                    activeOpacity={0.9}
                  >
                    <View style={styles.floatingCartLeft}>
                      <View style={styles.floatingBagIcon}>
                        <Ionicons name="bag-handle" size={20} color={COLORS.textWhite} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <View style={styles.floatingMetaRow}>
                          <Text style={styles.floatingCountText}>
                            {cartCount} {cartCount === 1 ? 'item' : 'items'}
                          </Text>
                          <Text style={styles.floatingDot}>•</Text>
                          <Text style={styles.floatingTotalText}>₹{cartTotal}</Text>
                        </View>
                        <Text style={styles.floatingSummaryText} numberOfLines={1}>
                          {cart
                            .map((c) => `${c.quantity}x ${c.name}${c.variant ? ` (${c.variant})` : ''}`)
                            .join(', ')}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.viewCartPill}>
                      <Text style={styles.viewCartPillText}>View Cart</Text>
                      <Ionicons name="chevron-forward" size={15} color={COLORS.primary} />
                    </View>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          )}

          {/* STEP 2: CART REVIEW */}
          {step === 'cart' && (
            <View style={styles.stepWrapper}>
              <ScrollView
                style={styles.scrollBody}
                contentContainerStyle={[
                  styles.cartScrollContent,
                  cart.length > 0 && { paddingBottom: 105 },
                ]}
                showsVerticalScrollIndicator={false}
              >
                {cart.length === 0 ? (
                  <View style={styles.emptyCard}>
                    <View style={styles.emptyIconBox}>
                      <Ionicons name="bag-handle-outline" size={34} color={COLORS.primary} />
                    </View>
                    <Text style={styles.emptyTitle}>Your Cart is Empty</Text>
                    <Text style={styles.emptySubtitle}>
                      No cakes selected yet. Browse the menu collection to add cakes to this order.
                    </Text>
                    <TouchableOpacity
                      style={styles.exploreMenuBtn}
                      onPress={() => setStep('menu')}
                    >
                      <Text style={styles.exploreMenuBtnText}>Explore Cake Menu</Text>
                      <Ionicons name="chevron-forward" size={16} color={COLORS.textWhite} />
                    </TouchableOpacity>
                  </View>
                ) : (
                  <View style={styles.cartCardsStack}>
                    {/* Selected Cakes Card */}
                    <View style={styles.whiteCard}>
                      <View style={styles.cartCardHeader}>
                        <Text style={styles.cartCardHeading}>
                          SELECTED CAKES ({cartCount})
                        </Text>
                        <TouchableOpacity
                          style={styles.addMorePill}
                          onPress={() => setStep('menu')}
                        >
                          <Ionicons name="add" size={13} color={COLORS.primaryDark} />
                          <Text style={styles.addMoreText}>Add More</Text>
                        </TouchableOpacity>
                      </View>

                      <View style={styles.cartList}>
                        {cart.map((item, idx) => {
                          const imageUri = resolveMediaUrl(item.image);
                          const maxAllowed = takeaway ? Math.min(5, stock(item.originalItemId, item.variant || '')) : Math.max(5, item.quantity);
                          return (
                            <View
                              key={item.id}
                              style={[
                                styles.cartRow,
                                idx < cart.length - 1 && styles.cartRowDivider,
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
                                    <Ionicons name="gift" size={22} color={COLORS.primary} />
                                  </View>
                                )}
                              </View>

                              <View style={{ flex: 1, minWidth: 0 }}>
                                <View style={styles.cartNameRow}>
                                  <Text style={styles.cartItemName} numberOfLines={1}>
                                    {item.name}
                                  </Text>
                                  {item.variant ? (
                                    <View style={styles.cartVariantPill}>
                                      <Text style={styles.cartVariantText}>{item.variant}</Text>
                                    </View>
                                  ) : null}
                                </View>
                                <Text style={styles.cartItemPrice}>
                                  ₹{item.price} each  •  ₹{Math.round(item.price * 100) * item.quantity / 100}
                                </Text>
                              </View>

                              <View style={styles.cardStepper}>
                                <TouchableOpacity
                                  style={styles.cardStepBtn}
                                  onPress={() => updateQuantity(item.id, -1)}
                                >
                                  <Ionicons name="remove" size={14} color={COLORS.primaryDark} />
                                </TouchableOpacity>
                                <Text style={styles.cardStepQty}>{item.quantity}</Text>
                                <TouchableOpacity
                                  style={[
                                    styles.cardStepBtn,
                                    item.quantity >= maxAllowed && { opacity: 0.35 },
                                  ]}
                                  disabled={item.quantity >= maxAllowed}
                                  onPress={() =>
                                    item.quantity < maxAllowed && updateQuantity(item.id, 1)
                                  }
                                >
                                  <Ionicons name="add" size={14} color={COLORS.primaryDark} />
                                </TouchableOpacity>
                              </View>

                              <TouchableOpacity
                                style={styles.trashBtn}
                                onPress={() => removeFromCart(item.id)}
                              >
                                <Ionicons name="trash-outline" size={16} color={COLORS.textLight} />
                              </TouchableOpacity>
                            </View>
                          );
                        })}
                      </View>
                    </View>

                    {/* Total Card */}
                    <View style={styles.totalSummaryCard}>
                      <Text style={styles.billTotalLabel}>Total</Text>
                      <Text style={styles.billTotalVal}>₹{cartTotal}</Text>
                    </View>
                  </View>
                )}
              </ScrollView>

              {/* Sticky Bottom Continue Bar matching webMenu CartPage */}
              {cart.length > 0 && (
                <View style={styles.stickyBottomFooter}>
                  <TouchableOpacity
                    style={styles.continueCtaBar}
                    onPress={() => setStep('checkout')}
                    activeOpacity={0.9}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.continueSubLabel}>NEXT: CUSTOMER & PICKUP DETAILS</Text>
                      <Text style={styles.continueTitle}>
                        {isEditing ? 'Review Details' : 'Checkout'} • ₹{cartTotal}{' '}
                        <Text style={styles.continueCountMuted}>
                          ({cartCount} {cartCount === 1 ? 'cake' : 'cakes'})
                        </Text>
                      </Text>
                    </View>
                    <View style={styles.continueWhitePill}>
                      <Text style={styles.continueWhiteText}>Continue</Text>
                      <Ionicons name="chevron-forward" size={15} color={COLORS.primary} />
                    </View>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          )}

          {/* STEP 3: CHECKOUT / ORDER DETAILS */}
          {step === 'checkout' && (
            <View style={styles.stepWrapper}>
              <ScrollView
                style={styles.scrollBody}
                contentContainerStyle={[
                  styles.checkoutScrollContent,
                  keyboardVisible && { paddingBottom: 20 },
                ]}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
              >
              {/* Unified Customer & Pickup Card */}
              <View style={styles.stackedCard}>
                {/* Row 1: Name */}
                <View style={[styles.stackedRow, styles.stackedDivider]}>
                  <Ionicons name="person-outline" size={17} color={COLORS.textSecondary} />
                  <View style={styles.stackedFieldCol}>
                    <Text style={styles.stackedLabel}>Customer name</Text>
                    <TextInput
                      style={styles.stackedInput}
                      placeholder="Enter name"
                      placeholderTextColor={COLORS.textLight}
                      value={name}
                      onChangeText={(val) => {
                        setName(val);
                        if (validationError) setValidationError(null);
                      }}
                    />
                  </View>
                </View>

                {/* Row 2: Phone */}
                <View style={[styles.stackedRow, styles.stackedDivider]}>
                  <Ionicons name="call-outline" size={18} color={COLORS.textSecondary} />
                  <View style={styles.stackedFieldCol}>
                    <Text style={styles.stackedLabel}>Phone Number</Text>
                    <View style={styles.phoneInputRow}>
                      <TouchableOpacity
                        style={styles.countryPickerBtn}
                        onPress={() => setCountryPickerTarget('primary')}
                        activeOpacity={0.75}
                        accessibilityRole="button"
                        accessibilityLabel={`Select country code, currently ${primaryCountry.name} ${primaryCountry.dialCode}`}
                      >
                        <Text style={styles.countryFlag}>{primaryCountry.flag}</Text>
                        <Text style={styles.countryPrefix}>{primaryCountry.dialCode}</Text>
                        <Ionicons name="chevron-down" size={13} color={COLORS.primaryDark} />
                      </TouchableOpacity>
                      <TextInput
                        style={styles.phoneField}
                        placeholder={
                          primaryCountry.dialCode === '+91'
                            ? '10-digit mobile number'
                            : 'Enter phone number'
                        }
                        placeholderTextColor={COLORS.textLight}
                        keyboardType="phone-pad"
                        maxLength={primaryCountry.maxDigits || 15}
                        value={phone}
                        onChangeText={(val) => {
                          setPhone(sanitizePhoneDigits(val, primaryCountry));
                          if (validationError) setValidationError(null);
                        }}
                      />
                    </View>
                  </View>
                  {isValidPhoneForCountry(phone, primaryCountry) && (
                    <Ionicons name="checkmark" size={18} color={COLORS.success} />
                  )}
                  {!showAdditionalPhone && (
                    <TouchableOpacity
                      style={styles.addPhoneBtn}
                      onPress={() => {
                        setAdditionalCountry(DEFAULT_COUNTRY);
                        setShowAdditionalPhone(true);
                        if (validationError) setValidationError(null);
                      }}
                      activeOpacity={0.75}
                      accessibilityRole="button"
                      accessibilityLabel="Add additional phone number"
                    >
                      <Ionicons name="add" size={18} color={COLORS.primaryDark} />
                    </TouchableOpacity>
                  )}
                </View>

                {/* Row 2b: Optional Additional Phone */}
                {showAdditionalPhone && (
                  <View style={[styles.stackedRow, styles.stackedDivider]}>
                    <Ionicons name="call-outline" size={18} color={COLORS.primary} />
                    <View style={styles.stackedFieldCol}>
                      <Text style={styles.stackedLabel}>Additional Phone Number (Optional)</Text>
                      <View style={styles.phoneInputRow}>
                        <TouchableOpacity
                          style={styles.countryPickerBtn}
                          onPress={() => setCountryPickerTarget('additional')}
                          activeOpacity={0.75}
                          accessibilityRole="button"
                          accessibilityLabel={`Select country code for additional number, currently ${additionalCountry.name} ${additionalCountry.dialCode}`}
                        >
                          <Text style={styles.countryFlag}>{additionalCountry.flag}</Text>
                          <Text style={styles.countryPrefix}>{additionalCountry.dialCode}</Text>
                          <Ionicons name="chevron-down" size={13} color={COLORS.primaryDark} />
                        </TouchableOpacity>
                        <TextInput
                          style={styles.phoneField}
                          placeholder={
                            additionalCountry.dialCode === '+91'
                              ? '10-digit mobile number'
                              : 'Enter additional number'
                          }
                          placeholderTextColor={COLORS.textLight}
                          keyboardType="phone-pad"
                          maxLength={additionalCountry.maxDigits || 15}
                          value={additionalPhone}
                          onChangeText={(val) => {
                            setAdditionalPhone(sanitizePhoneDigits(val, additionalCountry));
                            if (validationError) setValidationError(null);
                          }}
                        />
                      </View>
                    </View>
                    {additionalPhone.length > 0 && isValidPhoneForCountry(additionalPhone, additionalCountry) && (
                      <Ionicons name="checkmark" size={18} color={COLORS.success} />
                    )}
                    <TouchableOpacity
                      style={styles.removePhoneBtn}
                      onPress={() => {
                        setAdditionalPhone('');
                        setAdditionalCountry(DEFAULT_COUNTRY);
                        setShowAdditionalPhone(false);
                        if (validationError) setValidationError(null);
                      }}
                      activeOpacity={0.75}
                      accessibilityRole="button"
                      accessibilityLabel="Remove additional phone number"
                    >
                      <Ionicons name="close" size={16} color={COLORS.textSecondary} />
                    </TouchableOpacity>
                  </View>
                )}

                {/* Pickup date and time — compact inline row */}
                <View style={[styles.stackedDivider, styles.pickupSection]}>
                  <TouchableOpacity
                    style={styles.pickupTapArea}
                    onPress={() => handleModeSelect('schedule')}
                    activeOpacity={0.75}
                  >
                    <Ionicons name="calendar-outline" size={17} color={COLORS.textSecondary} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.stackedLabel}>Pickup</Text>
                      <Text
                        style={[
                          styles.pickupValueText,
                          !pickupActive && { color: COLORS.textLight, fontWeight: '500' },
                        ]}
                        numberOfLines={1}
                      >
                        {pickupActive ? pickupDisplay : 'Choose type'}
                      </Text>
                    </View>
                  </TouchableOpacity>

                  <View style={styles.modePillsRow}>
                    <TouchableOpacity
                      style={[styles.modePill, pickupMode === 'now' && styles.modePillActive]}
                      onPress={() => handleModeSelect('now')}
                    >
                      <Text
                        style={[
                          styles.modePillText,
                          pickupMode === 'now' && styles.modePillTextActive,
                        ]}
                      >
                        Takeaway
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.modePill, hasScheduledSlot && styles.modePillActive]}
                      onPress={() => handleModeSelect('schedule')}
                    >
                      <Text
                        style={[
                          styles.modePillText,
                          hasScheduledSlot && styles.modePillTextActive,
                        ]}
                      >
                        Schedule
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>

                <View style={styles.stockSection}>
                  {cart.map(line => {
                    if (line.custom) return (
                      <Text key={line.id} style={styles.stockMeta}>
                        {line.name} · {line.variant} · Custom kitchen request
                      </Text>
                    );
                    const live = stock(line.originalItemId, line.variant || '');
                    const baking = isEditing ? 0 : bakingCount(line);
                    const disabled = !live && !baking;
                    const selected = !disabled && checked(line);
                    const fresh = selected ? Math.max(0, line.quantity - live - baking) : line.quantity;

                    if (pickupMode === 'now') {
                      const shortStock = live < line.quantity;
                      const deficit = Math.max(0, line.quantity - live);
                      const inOther = otherStock(line.originalItemId, line.variant || '');
                      const canTransferHere = shortStock && !isEditing && inOther >= deficit;
                      return (
                        <View
                          key={line.id}
                          style={[
                            styles.stockCheckRow,
                            shortStock && styles.stockCheckRowUnavailable,
                            canTransferHere && styles.stockCheckRowTransfer,
                          ]}
                        >
                          <Ionicons
                            name={shortStock ? (canTransferHere ? 'swap-horizontal-outline' : 'alert-circle-outline') : 'checkmark-circle'}
                            size={18}
                            color={shortStock ? (canTransferHere ? COLORS.primary : COLORS.danger) : COLORS.success}
                          />
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Text style={[styles.stockTitle, shortStock && !canTransferHere && styles.stockTitleUnavailable]} numberOfLines={1}>
                              {line.name} {line.variant}
                            </Text>
                            <Text style={[styles.stockMeta, shortStock && !canTransferHere && styles.stockMetaUnavailable]}>
                              {canTransferHere
                                ? `${live} in ${thisShopLabel} · ${inOther} in ${otherShopLabel}`
                                : live === 0
                                ? `No live cake in ${thisShopLabel}`
                                : shortStock
                                ? `Only ${live} live · need ${line.quantity}`
                                : `${live} live in ${thisShopLabel}`}
                            </Text>
                          </View>
                          {canTransferHere ? (
                            <TouchableOpacity
                              disabled={Boolean(transferringKey)}
                              onPress={() => transferFromOther(line, deficit)}
                              style={[styles.transferInlineBtn, transferringKey === line.id && { opacity: 0.5 }]}
                              accessibilityRole="button"
                              accessibilityLabel={`Transfer ${deficit} from ${otherShopLabel}`}
                            >
                              <Text style={styles.transferInlineBtnText}>
                                {transferringKey === line.id ? 'Moving…' : `Pull ${deficit} from ${otherShopLabel}`}
                              </Text>
                            </TouchableOpacity>
                          ) : live === 0 && (
                            <View style={styles.noLiveBadge}>
                              <Text style={styles.noLiveBadgeText}>No live cake</Text>
                            </View>
                          )}
                        </View>
                      );
                    }

                    return (
                      <TouchableOpacity
                        key={line.id}
                        accessibilityRole="checkbox"
                        disabled={disabled}
                        accessibilityState={{ checked: selected, disabled }}
                        aria-checked={selected}
                        onPress={() => setChoices(prev => ({ ...prev, [line.id]: !selected }))}
                        style={[
                          styles.stockCheckRow,
                          selected && styles.stockCheckRowSelected,
                          disabled && styles.stockCheckRowUnavailable,
                        ]}
                      >
                        <Ionicons
                          name={disabled ? 'ban-outline' : selected ? 'checkbox' : 'square-outline'}
                          size={20}
                          color={disabled ? COLORS.danger : selected ? COLORS.primary : COLORS.textSecondary}
                        />
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text
                            style={[styles.stockTitle, disabled && styles.stockTitleUnavailable]}
                            numberOfLines={1}
                          >
                            Use existing {line.name} {line.variant}
                          </Text>
                          <Text style={[styles.stockMeta, disabled && styles.stockMetaUnavailable]}>
                            {disabled
                              ? `No live cake now${!isEditing ? ' · Bake fresh' : ''}`
                              : `${live} live${!isEditing ? ' · ' + baking + ' baking' + (fresh ? ' · Bake ' + fresh + ' new' : '') : ''}`}
                          </Text>
                        </View>
                        {disabled && (
                          <View style={styles.noLiveBadge}>
                            <Text style={styles.noLiveBadgeText}>No live</Text>
                          </View>
                        )}
                      </TouchableOpacity>
                    );
                  })}
                  {pickupMode === 'now' && hasTakeawayShortfall && shortTakeawayLines.some(line => otherStock(line.originalItemId, line.variant || '') < Math.max(0, line.quantity - stock(line.originalItemId, line.variant || ''))) && (
                    <View style={styles.overrideBox}>
                      <Text style={styles.overrideLabel}>
                        Sell with review flag (choose reason):
                      </Text>
                      <View style={styles.overrideChips}>
                        {[
                          `Missing in ${otherShopLabel}`,
                          'Wrong weight logged',
                          'Extra bake',
                        ].map((reason) => {
                          const active = stockOverrideReason === reason;
                          return (
                            <TouchableOpacity
                              key={reason}
                              accessibilityRole="radio"
                              accessibilityState={{ selected: active }}
                              onPress={() => {
                                setStockOverrideReason(active ? '' : reason);
                                if (validationError) setValidationError(null);
                              }}
                              style={[styles.overrideChip, active && styles.overrideChipActive]}
                            >
                              <Text style={[styles.overrideChipText, active && styles.overrideChipTextActive]}>
                                {reason}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    </View>
                  )}
                </View>

                {/* Row 4: Writing on Cake */}
                <View style={styles.stackedRow}>
                  <Ionicons name="create-outline" size={17} color={COLORS.textSecondary} />
                  <View style={styles.stackedFieldCol}>
                    <Text style={styles.stackedLabel}>Writing on cake (optional)</Text>
                    <TextInput
                      style={styles.stackedInput}
                      placeholder="e.g. Happy Birthday..."
                      placeholderTextColor={COLORS.textLight}
                      value={notes}
                      onChangeText={setNotes}
                    />
                  </View>
                </View>
              </View>

              <Bill
                subtotal={cartTotal}
                discount={discount}
                setDiscount={setDiscount}
                payment={payment}
                setPayment={isEditing ? null : updatePayment}
                direct={directSale}
                order={editingOrder}
                cartItems={cart}
                onEditItems={() => setStep(cart.length > 0 ? 'cart' : 'menu')}
                style={styles.checkoutBillCard}
              />
              </ScrollView>

              {!keyboardVisible && (
                <View
                  style={[
                    styles.checkoutBottomFooter,
                    { paddingBottom: Math.max(insets.bottom, 12) },
                  ]}
                >
                  {validationError && (
                    <View style={styles.errorBanner}>
                      <Ionicons name="warning-outline" size={16} color={COLORS.danger} />
                      <Text style={styles.errorBannerText}>{validationError}</Text>
                    </View>
                  )}

                  {errorMessage && (
                    <View style={styles.errorBanner}>
                      <Ionicons name="alert-circle-outline" size={16} color={COLORS.danger} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.errorBannerTitle}>Order Could Not Be Saved</Text>
                        <Text style={styles.errorBannerText}>{errorMessage}</Text>
                      </View>
                    </View>
                  )}

                  {/* Primary Pill CTA Button pinned at bottom */}
                  {cart.length === 0 ? (
                    <TouchableOpacity
                      style={styles.primaryPillBtn}
                      onPress={() => setStep('menu')}
                      activeOpacity={0.85}
                    >
                      <Text style={styles.primaryPillBtnText}>Browse Menu to Order</Text>
                    </TouchableOpacity>
                  ) : directSale && currentUser?.role === 'staff' ? (
                    <DeliverySlider disabled={isSubmitting} onConfirm={handleSubmitOrder} />
                  ) : (
                    <TouchableOpacity
                      style={[styles.primaryPillBtn, isSubmitting && { opacity: 0.6 }]}
                      onPress={handleSubmitOrder}
                      disabled={isSubmitting}
                      activeOpacity={0.85}
                    >
                      <Text style={styles.primaryPillBtnText}>
                        {isSubmitting
                          ? isEditing
                            ? 'Saving Changes...'
                            : 'Placing Order...'
                          : directSale
                          ? `Confirm takeaway • ${amountLabel}`
                          : isEditing
                          ? `Save Order Changes • ${amountLabel}`
                          : `Place Order • ${amountLabel}`}
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
              )}
            </View>
          )}
        </View>
      </KeyboardAvoidingView>
      </GestureHandlerRootView>

      {/* Item Detail Modal */}
      <OrderItemDetailModal stockLimit={takeaway ? stock : null}
        item={selectedDetailItem}
        visible={Boolean(selectedDetailItem)}
        onClose={() => setSelectedDetailItem(null)}
        categories={categories}
        cart={cart}
        onSetItemQuantity={setItemQuantity}
        onRemoveFromCart={removeFromCart}
      />

      {/* Calendar & Alarm Time Picker Modal */}
      <BookingDateTimeModal
        visible={dateTimeModalOpen}
        initialDate={selectedDate}
        initialTime={selectedTime}
        onClose={() => setDateTimeModalOpen(false)}
        onConfirm={handleModalConfirm}
      />

      {/* Country Code Picker Modal */}
      <CountryCodePicker
        visible={Boolean(countryPickerTarget)}
        selectedCountry={
          countryPickerTarget === 'additional' ? additionalCountry : primaryCountry
        }
        onSelect={(country) => {
          if (countryPickerTarget === 'additional') {
            setAdditionalCountry(country);
            setAdditionalPhone((prev) => sanitizePhoneDigits(prev, country));
          } else {
            setPrimaryCountry(country);
            setPhone((prev) => sanitizePhoneDigits(prev, country));
          }
          if (validationError) setValidationError(null);
        }}
        onClose={() => setCountryPickerTarget(null)}
      />
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(26, 16, 43, 0.52)',
    justifyContent: 'flex-end',
  },
  sheetContainer: {
    flex: 1,
    width: '100%',
    backgroundColor: COLORS.background,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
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
    borderBottomColor: COLORS.borderLight,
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
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerLogoBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontFamily: FONTS.display,
    fontSize: 17,
    fontWeight: '700',
    color: COLORS.textPrimary,
    letterSpacing: -0.2,
  },
  headerSubtitle: {
    fontSize: 11,
    fontWeight: '500',
    color: COLORS.textSecondary,
    letterSpacing: 0.2,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  clearCartBtn: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: COLORS.dangerLight,
  },
  clearCartText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.danger,
  },
  headerPricePill: {
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 14,
  },
  headerPriceText: {
    fontSize: 12,
    fontWeight: '900',
    color: COLORS.primaryDark,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: COLORS.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editStepBar: {
    flexDirection: 'row',
    backgroundColor: COLORS.surface,
    paddingHorizontal: 16,
    paddingVertical: 8,
    gap: 8,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  editStepPill: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: COLORS.surfaceAlt,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  editStepPillActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  editStepText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  editStepTextActive: {
    color: COLORS.textWhite,
    fontWeight: '800',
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
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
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
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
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
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  sectionIndexText: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.primaryDark,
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
    borderColor: COLORS.borderLight,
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
    width: 88,
    height: 88,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    position: 'relative',
  },
  menuThumbImg: {
    width: '100%',
    height: '100%',
  },
  menuThumbFallback: {
    flex: 1,
    backgroundColor: COLORS.primaryLight,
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
  offerPill: {
    backgroundColor: COLORS.danger,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  offerPillText: {
    color: COLORS.textWhite,
    fontSize: 9,
    fontWeight: '800',
  },
  menuCardTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
    lineHeight: 18,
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
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
  },
  variantChipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  variantChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primaryDark,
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
  priceGroup: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
  },
  menuCardPrice: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  menuCardOrigPrice: {
    fontSize: 12,
    color: COLORS.textLight,
    textDecorationLine: 'line-through',
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 11,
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
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    borderRadius: 8,
  },
  cardStepBtn: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardStepQty: {
    width: 24,
    textAlign: 'center',
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  floatingBarWrap: {
    position: 'absolute',
    left: 14,
    right: 14,
    bottom: Platform.OS === 'ios' ? 20 : 14,
  },
  floatingCartBar: {
    backgroundColor: COLORS.primary,
    borderRadius: 16,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    ...SHADOWS.lg,
  },
  floatingCartLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 0,
  },
  floatingBagIcon: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  floatingMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  floatingCountText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primaryBorder,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  floatingDot: {
    color: COLORS.primaryBorderStrong,
  },
  floatingTotalText: {
    fontSize: 15,
    fontWeight: '900',
    color: COLORS.textWhite,
  },
  floatingSummaryText: {
    fontSize: 11,
    color: COLORS.primaryLight,
    marginTop: 1,
  },
  viewCartPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.surface,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
  },
  viewCartPillText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.primaryDark,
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
    backgroundColor: COLORS.primaryLight,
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
  exploreMenuBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 12,
    marginTop: 16,
  },
  exploreMenuBtnText: {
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
  },
  cartCardHeading: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.textSecondary,
    letterSpacing: 0.6,
  },
  addMorePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 12,
  },
  addMoreText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  cartList: {},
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
    width: 50,
    height: 50,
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
    backgroundColor: COLORS.primaryLight,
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
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 5,
  },
  cartVariantText: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  cartItemPrice: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.primaryDark,
    marginTop: 2,
  },
  trashBtn: {
    padding: 6,
  },
  totalSummaryCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: COLORS.primarySoft,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
  },
  billTotalLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textSecondary,
    letterSpacing: 0.3,
  },
  billTotalVal: {
    fontFamily: FONTS.display,
    fontSize: 22,
    fontWeight: '700',
    color: COLORS.primaryDark,
    fontVariant: ['tabular-nums'],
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
  continueCtaBar: {
    backgroundColor: COLORS.primary,
    borderRadius: 16,
    paddingVertical: 13,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    ...SHADOWS.md,
  },
  continueSubLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.primaryBorder,
    letterSpacing: 0.5,
  },
  continueTitle: {
    fontSize: 15,
    fontWeight: '900',
    color: COLORS.textWhite,
    marginTop: 1,
  },
  continueCountMuted: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.primaryLight,
  },
  continueWhitePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.surface,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 12,
  },
  continueWhiteText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  checkoutScrollContent: {
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 14,
    gap: 10,
  },
  checkoutBottomFooter: {
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
    paddingHorizontal: 14,
    paddingTop: 10,
    gap: 8,
    ...SHADOWS.md,
  },
  checkoutBillCard: {
    marginVertical: 0,
  },
  pickupSection: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  stockSection: {
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  stockCheckRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
    paddingHorizontal: 9,
    borderRadius: 10,
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  stockCheckRowSelected: {
    backgroundColor: COLORS.primarySoft,
    borderColor: COLORS.primaryBorderStrong,
  },
  stockCheckRowUnavailable: {
    backgroundColor: COLORS.dangerLight,
    borderColor: COLORS.dangerBorder,
  },
  stockCheckRowTransfer: {
    backgroundColor: COLORS.primarySoft,
    borderColor: COLORS.primaryBorderStrong,
  },
  transferInlineBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: 9,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  transferInlineBtnText: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.textWhite,
  },
  overrideBox: {
    gap: 6,
    padding: 8,
    borderRadius: 10,
    backgroundColor: COLORS.warningLight,
    borderWidth: 1,
    borderColor: '#F5DFAA',
  },
  overrideLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.warning,
  },
  overrideChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  overrideChip: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: '#E8CC88',
  },
  overrideChipActive: {
    backgroundColor: COLORS.warning,
    borderColor: COLORS.warning,
  },
  overrideChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.warning,
  },
  overrideChipTextActive: {
    color: COLORS.textWhite,
  },
  stockTitle: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  stockTitleUnavailable: {
    color: COLORS.textSecondary,
  },
  stockMeta: {
    fontSize: 11,
    color: COLORS.textSecondary,
  },
  stockMetaUnavailable: {
    color: COLORS.danger,
    fontWeight: '600',
  },
  noLiveBadge: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.dangerBorder,
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  noLiveBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.danger,
  },
  editItemsLink: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.primary,
    textDecorationLine: 'underline',
  },
  stackedCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
    ...SHADOWS.sm,
  },
  stackedTopStrip: {
    backgroundColor: COLORS.primary,
    paddingVertical: 5,
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  stackedTopStripText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textWhite,
    letterSpacing: 0.2,
  },
  stackedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 10,
  },
  stackedDivider: {
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  stackedFieldCol: {
    flex: 1,
    minWidth: 0,
  },
  stackedLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.textSecondary,
    marginBottom: 1,
  },
  stackedInput: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
    paddingVertical: 1,
  },
  phoneInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  countryPickerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 9,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
  },
  countryFlag: {
    fontSize: 14,
  },
  countryPrefix: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.primaryDark,
    fontVariant: ['tabular-nums'],
  },
  phoneField: {
    flex: 1,
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
    paddingVertical: 2,
    minWidth: 0,
  },
  addPhoneBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  removePhoneBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickupTapArea: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 0,
  },
  pickupValueText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  modePillsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 0,
  },
  modePill: {
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
  },
  modePillActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primaryDark,
  },
  modePillText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  modePillTextActive: {
    color: COLORS.textWhite,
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
  errorBannerTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.danger,
  },
  errorBannerText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.danger,
    flex: 1,
  },
  primaryPillBtn: {
    backgroundColor: COLORS.primary,
    paddingVertical: 13,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    ...SHADOWS.md,
  },
  primaryPillBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.textWhite,
  },
});
