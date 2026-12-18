// src/screens/EditScreen.jsx
import React, { useMemo, useState } from 'react';
import {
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
import * as Haptics from 'expo-haptics';
import { BlurTargetView } from 'expo-blur';
import { COLORS, SHADOWS } from '../theme/colors';
import { useToast } from '../context/ToastContext';
import { useScreenBlurTarget } from '../context/BlurTargetContext';
import { Header } from '../components/Header';
import { LiquidGlassSurface } from '../components/LiquidGlassSurface';
import { PressableScale } from '../components/PressableScale';
import { MenuManagementScreen } from './MenuManagementScreen';

const INITIAL_STOCK_ITEMS = [
  {
    id: 'stk-1',
    name: 'Belgian Dark Couverture (54%)',
    category: 'Chocolate & Ganache',
    quantity: 14,
    minLevel: 5,
    unit: 'kg',
    updatedAt: 'Today • 09:00 AM',
  },
  {
    id: 'stk-2',
    name: 'Whipped Dairy Cream',
    category: 'Dairy & Cream',
    quantity: 4,
    minLevel: 6,
    unit: 'L',
    updatedAt: 'Today • 09:20 AM',
  },
  {
    id: 'stk-3',
    name: 'Mascarpone Cheese Tubs',
    category: 'Dairy & Cream',
    quantity: 9,
    minLevel: 4,
    unit: 'kg',
    updatedAt: 'Today • 08:45 AM',
  },
  {
    id: 'stk-4',
    name: 'Roasted Pistachio Paste',
    category: 'Fillings & Nuts',
    quantity: 3,
    minLevel: 3,
    unit: 'kg',
    updatedAt: 'Yesterday • 06:15 PM',
  },
  {
    id: 'stk-5',
    name: 'Vanilla Sponge Base (8-inch)',
    category: 'Baked Bases',
    quantity: 12,
    minLevel: 5,
    unit: 'pcs',
    updatedAt: 'Today • 08:00 AM',
  },
];

const INITIAL_TAKEN_HISTORY = [
  {
    id: 'stkh-1',
    itemName: 'Mascarpone Cheese Tubs',
    quantity: 2,
    unit: 'kg',
    purpose: 'Tiramisu Tubs (6x)',
    takenBy: 'Ananya K.',
    timestamp: 'Today • 09:50 AM',
  },
  {
    id: 'stkh-2',
    itemName: 'Belgian Dark Couverture (54%)',
    quantity: 3,
    unit: 'kg',
    purpose: 'French Chocolate Truffle Batch',
    takenBy: 'Rahul M.',
    timestamp: 'Today • 09:10 AM',
  },
  {
    id: 'stkh-3',
    itemName: 'Roasted Pistachio Paste',
    quantity: 1,
    unit: 'kg',
    purpose: 'Chocolate Pistachio Kunafa Cake',
    takenBy: 'Ananya K.',
    timestamp: 'Today • 08:35 AM',
  },
];

function nowTimeLabel() {
  return `Today • ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

const StockManagementPanel = () => {
  const { showToast } = useToast();
  const [stockTab, setStockTab] = useState('available'); // 'available' | 'taken'
  const [searchQuery, setSearchQuery] = useState('');
  const [stockItems, setStockItems] = useState(INITIAL_STOCK_ITEMS);
  const [takenHistory, setTakenHistory] = useState(INITIAL_TAKEN_HISTORY);

  const [takeModalTarget, setTakeModalTarget] = useState(null);
  const [takeQty, setTakeQty] = useState('1');
  const [takePurpose, setTakePurpose] = useState('');

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState('Ingredients');
  const [newQty, setNewQty] = useState('5');
  const [newUnit, setNewUnit] = useState('kg');

  const filteredStock = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return stockItems;
    return stockItems.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q)
    );
  }, [stockItems, searchQuery]);

  const filteredHistory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return takenHistory;
    return takenHistory.filter(
      (h) =>
        h.itemName.toLowerCase().includes(q) ||
        h.purpose.toLowerCase().includes(q) ||
        h.takenBy.toLowerCase().includes(q)
    );
  }, [takenHistory, searchQuery]);

  const lowStockCount = useMemo(
    () => stockItems.filter((item) => item.quantity <= item.minLevel).length,
    [stockItems]
  );

  const handleRestock = (item, delta) => {
    if (delta < 0 && item.quantity <= 0) return;
    const ts = nowTimeLabel();
    setStockItems((prev) =>
      prev.map((entry) =>
        entry.id === item.id
          ? { ...entry, quantity: Math.max(0, entry.quantity + delta), updatedAt: ts }
          : entry
      )
    );
    showToast(`${item.name} stock updated`);
  };

  const openTakeForPrep = (item) => {
    setTakeModalTarget(item);
    setTakeQty('1');
    setTakePurpose('');
  };

  const handleConfirmTake = () => {
    if (!takeModalTarget) return;
    const amount = Math.max(1, parseInt(takeQty, 10) || 1);
    const actualTaken = Math.min(amount, takeModalTarget.quantity);
    if (actualTaken <= 0) {
      setTakeModalTarget(null);
      return;
    }
    const ts = nowTimeLabel();
    setStockItems((prev) =>
      prev.map((entry) =>
        entry.id === takeModalTarget.id
          ? { ...entry, quantity: Math.max(0, entry.quantity - actualTaken), updatedAt: ts }
          : entry
      )
    );
    setTakenHistory((prev) => [
      {
        id: `stkh-${Date.now()}`,
        itemName: takeModalTarget.name,
        quantity: actualTaken,
        unit: takeModalTarget.unit,
        purpose: takePurpose.trim() || 'Kitchen Preparation',
        takenBy: 'Kitchen Staff',
        timestamp: ts,
      },
      ...prev,
    ]);
    setTakeModalTarget(null);
    showToast(`Logged ${actualTaken} ${takeModalTarget.unit} for prep`);
  };

  const handleAddStockItem = () => {
    const cleanName = newName.trim();
    if (!cleanName) return;
    const qty = Math.max(1, parseInt(newQty, 10) || 1);
    setStockItems((prev) => [
      {
        id: `stk-${Date.now()}`,
        name: cleanName,
        category: newCategory.trim() || 'Ingredients',
        quantity: qty,
        minLevel: Math.max(1, Math.floor(qty / 3)),
        unit: newUnit.trim() || 'units',
        updatedAt: nowTimeLabel(),
      },
      ...prev,
    ]);
    setNewName('');
    setNewCategory('Ingredients');
    setNewQty('5');
    setNewUnit('kg');
    setAddModalOpen(false);
    setStockTab('available');
    showToast(`${cleanName} added to stock`);
  };

  return (
    <View style={styles.stockContainer}>
      {/* Search + Add Stock */}
      <View style={styles.topBar}>
        <View style={styles.searchBar}>
          <Ionicons name="search" size={16} color={COLORS.textLight} />
          <TextInput
            style={styles.searchInput}
            placeholder={
              stockTab === 'available'
                ? 'Search kitchen stock items...'
                : 'Search preparation stock history...'
            }
            placeholderTextColor={COLORS.textLight}
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <Ionicons name="close-circle" size={16} color={COLORS.textLight} />
            </TouchableOpacity>
          )}
        </View>

        <TouchableOpacity
          style={styles.addStockBtn}
          onPress={() => setAddModalOpen(true)}
          activeOpacity={0.85}
        >
          <Ionicons name="add" size={18} color={COLORS.textWhite} />
          <Text style={styles.addStockBtnText}>Add Stock</Text>
        </TouchableOpacity>
      </View>

      {/* Summary & Sub-tabs */}
      <View style={styles.stockTabsRow}>
        <TouchableOpacity
          style={[styles.stockSubTab, stockTab === 'available' && styles.stockSubTabActive]}
          onPress={() => setStockTab('available')}
          activeOpacity={0.85}
        >
          <Ionicons
            name="cube-outline"
            size={14}
            color={stockTab === 'available' ? COLORS.textWhite : COLORS.textSecondary}
          />
          <Text
            style={[
              styles.stockSubTabText,
              stockTab === 'available' && styles.stockSubTabTextActive,
            ]}
          >
            Available ({stockItems.length})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.stockSubTab, stockTab === 'taken' && styles.stockSubTabActive]}
          onPress={() => setStockTab('taken')}
          activeOpacity={0.85}
        >
          <Ionicons
            name="time-outline"
            size={14}
            color={stockTab === 'taken' ? COLORS.textWhite : COLORS.textSecondary}
          />
          <Text
            style={[
              styles.stockSubTabText,
              stockTab === 'taken' && styles.stockSubTabTextActive,
            ]}
          >
            Taken for Prep ({takenHistory.length})
          </Text>
        </TouchableOpacity>
      </View>

      <View style={styles.metaStrip}>
        <View style={styles.localPill}>
          <Ionicons name="flask-outline" size={12} color={COLORS.primary} />
          <Text style={styles.localPillText}>Kitchen Stock • Local UI Preview</Text>
        </View>
        {lowStockCount > 0 && (
          <View style={styles.lowStockSummaryPill}>
            <Ionicons name="alert-circle-outline" size={12} color={COLORS.danger} />
            <Text style={styles.lowStockSummaryText}>{lowStockCount} low stock</Text>
          </View>
        )}
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.stockListContent}
        showsVerticalScrollIndicator={false}
      >
        {stockTab === 'available' ? (
          filteredStock.length === 0 ? (
            <View style={styles.emptyBox}>
              <Ionicons name="cube-outline" size={34} color={COLORS.textLight} />
              <Text style={styles.emptyTitle}>No Stock Items Found</Text>
              <Text style={styles.emptySub}>Add stock items or adjust your search filter.</Text>
            </View>
          ) : (
            filteredStock.map((item) => {
              const isLow = item.quantity <= item.minLevel;
              return (
                <View key={item.id} style={styles.stockCard}>
                  <View style={styles.stockCardTop}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.stockCategory}>{item.category}</Text>
                      <Text style={styles.stockName}>{item.name}</Text>
                      <Text style={styles.stockUpdated}>Updated: {item.updatedAt}</Text>
                    </View>

                    <View style={{ alignItems: 'flex-end', gap: 6 }}>
                      <View style={[styles.statusBadge, isLow ? styles.lowBadge : styles.okBadge]}>
                        <Text style={[styles.statusBadgeText, isLow ? styles.lowText : styles.okText]}>
                          {isLow ? 'Low Stock' : 'Available'}
                        </Text>
                      </View>
                      <Text style={styles.qtyBig}>
                        {item.quantity} <Text style={styles.qtyUnit}>{item.unit}</Text>
                      </Text>
                    </View>
                  </View>

                  <View style={styles.stockActionRow}>
                    <View style={styles.stepperGroup}>
                      <TouchableOpacity
                        style={styles.stepperBtn}
                        onPress={() => handleRestock(item, -1)}
                      >
                        <Ionicons name="remove" size={15} color={COLORS.primaryDark} />
                      </TouchableOpacity>
                      <Text style={styles.stepperLabel}>Adjust</Text>
                      <TouchableOpacity
                        style={styles.stepperBtn}
                        onPress={() => handleRestock(item, 1)}
                      >
                        <Ionicons name="add" size={15} color={COLORS.primaryDark} />
                      </TouchableOpacity>
                    </View>

                    <TouchableOpacity
                      style={[styles.takePrepBtn, item.quantity <= 0 && { opacity: 0.45 }]}
                      disabled={item.quantity <= 0}
                      onPress={() => openTakeForPrep(item)}
                      activeOpacity={0.85}
                    >
                      <Ionicons name="flame-outline" size={15} color={COLORS.textWhite} />
                      <Text style={styles.takePrepBtnText}>Take for Prep</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })
          )
        ) : filteredHistory.length === 0 ? (
          <View style={styles.emptyBox}>
            <Ionicons name="time-outline" size={34} color={COLORS.textLight} />
            <Text style={styles.emptyTitle}>No Preparation History</Text>
            <Text style={styles.emptySub}>
              Stock items taken for kitchen preparation will appear here.
            </Text>
          </View>
        ) : (
          filteredHistory.map((entry) => (
            <View key={entry.id} style={styles.stockCard}>
              <View style={styles.stockCardTop}>
                <View style={{ flex: 1 }}>
                  <View style={styles.historyHeaderRow}>
                    <View style={styles.prepHistoryBadge}>
                      <Text style={styles.prepHistoryBadgeText}>Taken for Prep</Text>
                    </View>
                    <Text style={styles.stockUpdated}>{entry.timestamp}</Text>
                  </View>
                  <Text style={styles.stockName}>{entry.itemName}</Text>
                  <Text style={styles.historyPurpose}>
                    For: {entry.purpose} • By {entry.takenBy}
                  </Text>
                </View>

                <View style={styles.takenQtyPill}>
                  <Text style={styles.takenQtyText}>
                    -{entry.quantity} {entry.unit}
                  </Text>
                </View>
              </View>
            </View>
          ))
        )}
      </ScrollView>

      {/* Take for Preparation Modal */}
      <Modal
        visible={Boolean(takeModalTarget)}
        transparent
        animationType="slide"
        onRequestClose={() => setTakeModalTarget(null)}
      >
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior="padding"
          enabled={Platform.OS !== 'web'}
        >
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Take Stock for Preparation</Text>
              <TouchableOpacity onPress={() => setTakeModalTarget(null)} hitSlop={8}>
                <Ionicons name="close" size={20} color={COLORS.textSecondary} />
              </TouchableOpacity>
            </View>

            {takeModalTarget && (
              <ScrollView
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
                bounces={false}
              >
                <Text style={styles.modalItemTitle}>{takeModalTarget.name}</Text>
                <Text style={styles.modalItemSub}>
                  Available in kitchen: {takeModalTarget.quantity} {takeModalTarget.unit}
                </Text>

                <Text style={styles.fieldLabel}>QUANTITY TO TAKE ({takeModalTarget.unit})</Text>
                <TextInput
                  style={styles.modalInput}
                  keyboardType="number-pad"
                  value={takeQty}
                  onChangeText={setTakeQty}
                />

                <Text style={styles.fieldLabel}>PREPARATION PURPOSE / BATCH</Text>
                <TextInput
                  style={styles.modalInput}
                  placeholder="e.g. Truffle Cake batch, Tiramisu prep"
                  placeholderTextColor={COLORS.textLight}
                  value={takePurpose}
                  onChangeText={setTakePurpose}
                />

                <TouchableOpacity style={styles.submitModalBtn} onPress={handleConfirmTake}>
                  <Text style={styles.submitModalBtnText}>Log Taken for Preparation</Text>
                </TouchableOpacity>
              </ScrollView>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Add Stock Item Modal */}
      <Modal
        visible={addModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setAddModalOpen(false)}
      >
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior="padding"
          enabled={Platform.OS !== 'web'}
        >
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Add Kitchen Stock Item</Text>
              <TouchableOpacity onPress={() => setAddModalOpen(false)} hitSlop={8}>
                <Ionicons name="close" size={20} color={COLORS.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              bounces={false}
            >
              <Text style={styles.fieldLabel}>ITEM NAME</Text>
              <TextInput
                style={styles.modalInput}
                placeholder="e.g. Fresh Blueberries"
                placeholderTextColor={COLORS.textLight}
                value={newName}
                onChangeText={setNewName}
              />

              <Text style={styles.fieldLabel}>CATEGORY</Text>
              <TextInput
                style={styles.modalInput}
                placeholder="e.g. Fruits & Compotes"
                placeholderTextColor={COLORS.textLight}
                value={newCategory}
                onChangeText={setNewCategory}
              />

              <View style={styles.twoColRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.fieldLabel}>QUANTITY</Text>
                  <TextInput
                    style={styles.modalInput}
                    keyboardType="number-pad"
                    value={newQty}
                    onChangeText={setNewQty}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.fieldLabel}>UNIT</Text>
                  <TextInput
                    style={styles.modalInput}
                    placeholder="kg / L / pcs"
                    placeholderTextColor={COLORS.textLight}
                    value={newUnit}
                    onChangeText={setNewUnit}
                  />
                </View>
              </View>

              <TouchableOpacity
                style={[styles.submitModalBtn, !newName.trim() && { opacity: 0.5 }]}
                disabled={!newName.trim()}
                onPress={handleAddStockItem}
              >
                <Text style={styles.submitModalBtnText}>Add to Kitchen Stock</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
};

export const EditScreen = () => {
  const blurTargetRef = useScreenBlurTarget();
  const [activeSection, setActiveSection] = useState('menu'); // 'menu' | 'stock'

  return (
    <View style={styles.safeArea}>
      <View pointerEvents="none" style={styles.ambientTop} />
      <View pointerEvents="none" style={styles.ambientBottom} />

      <Header />

      {/* 2-way Liquid Glass Menu / Stock Switcher */}
      <View style={styles.segmentWrap}>
        <LiquidGlassSurface radius={20} intensity={64} tone="light" blurTarget={null} contentStyle={{ padding: 4 }}>
          <View style={styles.segmentBar}>
            <PressableScale
              containerStyle={{ flex: 1 }}
              style={[styles.segmentBtn, activeSection === 'menu' && styles.segmentBtnActive]}
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                setActiveSection('menu');
              }}
              haptic="selection"
            >
              <Ionicons
                name="gift-outline"
                size={15}
                color={activeSection === 'menu' ? COLORS.primaryDark : COLORS.textSecondary}
              />
              <Text
                style={[styles.segmentText, activeSection === 'menu' && styles.segmentTextActive]}
              >
                Menu
              </Text>
            </PressableScale>

            <PressableScale
              containerStyle={{ flex: 1 }}
              style={[styles.segmentBtn, activeSection === 'stock' && styles.segmentBtnActive]}
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                setActiveSection('stock');
              }}
              haptic="selection"
            >
              <Ionicons
                name="cube-outline"
                size={15}
                color={activeSection === 'stock' ? COLORS.primaryDark : COLORS.textSecondary}
              />
              <Text
                style={[styles.segmentText, activeSection === 'stock' && styles.segmentTextActive]}
              >
                Stock
              </Text>
            </PressableScale>
          </View>
        </LiquidGlassSurface>
      </View>

      <BlurTargetView ref={blurTargetRef} style={{ flex: 1 }}>
        {activeSection === 'menu' ? <MenuManagementScreen embedded /> : <StockManagementPanel />}
      </BlurTargetView>
    </View>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
    position: 'relative',
  },
  ambientTop: {
    position: 'absolute',
    top: -60,
    right: -70,
    width: 260,
    height: 260,
    borderRadius: 130,
    backgroundColor: COLORS.ambientPurple,
  },
  ambientBottom: {
    position: 'absolute',
    bottom: 20,
    left: -80,
    width: 240,
    height: 240,
    borderRadius: 120,
    backgroundColor: COLORS.ambientGold,
  },
  segmentWrap: {
    paddingHorizontal: 14,
    paddingTop: 4,
    paddingBottom: 4,
    backgroundColor: 'transparent',
  },
  segmentBar: {
    flexDirection: 'row',
    gap: 4,
  },
  segmentBtn: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
    gap: 6,
  },
  segmentBtnActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.82)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.95)',
  },
  segmentText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  segmentTextActive: {
    color: COLORS.primaryDark,
    fontWeight: '800',
  },
  stockContainer: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 6,
    gap: 10,
  },
  searchBar: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    gap: 8,
    ...SHADOWS.sm,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  addStockBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.primary,
    paddingVertical: 10,
    paddingHorizontal: 13,
    borderRadius: 12,
    gap: 4,
    ...SHADOWS.sm,
  },
  addStockBtnText: {
    color: COLORS.textWhite,
    fontSize: 13,
    fontWeight: '700',
  },
  stockTabsRow: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingVertical: 6,
    gap: 8,
  },
  stockSubTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 20,
    paddingVertical: 8,
    gap: 6,
  },
  stockSubTabActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  stockSubTabText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  stockSubTabTextActive: {
    color: COLORS.textWhite,
  },
  metaStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 6,
  },
  localPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  localPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  lowStockSummaryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.dangerLight,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  lowStockSummaryText: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.danger,
  },
  stockListContent: {
    padding: 16,
    paddingBottom: 112,
    gap: 12,
  },
  stockCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    ...SHADOWS.sm,
  },
  stockCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
  },
  stockCategory: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.primary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  stockName: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginTop: 2,
  },
  stockUpdated: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 3,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
  },
  okBadge: {
    backgroundColor: COLORS.successLight,
    borderColor: COLORS.successBorder,
  },
  lowBadge: {
    backgroundColor: COLORS.dangerLight,
    borderColor: COLORS.dangerBorder,
  },
  statusBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  okText: {
    color: COLORS.success,
  },
  lowText: {
    color: COLORS.danger,
  },
  qtyBig: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  qtyUnit: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  stockActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
  },
  stepperGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: 10,
    padding: 4,
    gap: 8,
  },
  stepperBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
    ...SHADOWS.sm,
  },
  stepperLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  takePrepBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.primary,
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 10,
    gap: 6,
  },
  takePrepBtnText: {
    color: COLORS.textWhite,
    fontSize: 12,
    fontWeight: '700',
  },
  historyHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  prepHistoryBadge: {
    backgroundColor: COLORS.infoLight,
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  prepHistoryBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.info,
    textTransform: 'uppercase',
  },
  historyPurpose: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 4,
  },
  takenQtyPill: {
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  takenQtyText: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: 44,
    paddingHorizontal: 20,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginTop: 10,
  },
  emptySub: {
    fontSize: 12,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginTop: 4,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(24, 17, 38, 0.5)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    width: '100%',
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    paddingBottom: 28,
    maxHeight: '88%',
    flexShrink: 1,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  modalItemTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  modalItemSub: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
    marginBottom: 8,
  },
  fieldLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.textSecondary,
    letterSpacing: 0.7,
    marginBottom: 6,
    marginTop: 10,
  },
  modalInput: {
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  twoColRow: {
    flexDirection: 'row',
    gap: 10,
  },
  submitModalBtn: {
    marginTop: 18,
    backgroundColor: COLORS.primary,
    paddingVertical: 13,
    borderRadius: 12,
    alignItems: 'center',
  },
  submitModalBtnText: {
    color: COLORS.textWhite,
    fontSize: 14,
    fontWeight: '800',
  },
});
