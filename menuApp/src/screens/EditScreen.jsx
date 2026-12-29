// src/screens/EditScreen.jsx
import React, { useEffect, useState } from 'react';
import {
  BackHandler,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import * as Haptics from 'expo-haptics';
import { BlurTargetView } from 'expo-blur';
import { COLORS, FONTS, SHADOWS, TYPE } from '../theme/colors';
import { useApp } from '../context/AppContext';
import { useScreenBlurTarget } from '../context/BlurTargetContext';
import { Header } from '../components/Header';
import { CookingFeatureBanner } from '../components/CookingFeatureBanner';
import { PressableScale } from '../components/PressableScale';
import { MenuManagementScreen } from './MenuManagementScreen';
import { CustomersScreen } from './HistoryScreen';
import { AnalyticsScreen } from './AnalyticsScreen';

const SECTION_TITLES = {
  menu: 'Menu',
  stock: 'Stock',
  finance: 'Finance',
  customers: 'Customers',
};

export const EditScreen = ({ route }) => {
  const { items, categories, customers, stats } = useApp();
  const navigation = useNavigation();
  const blurTargetRef = useScreenBlurTarget();
  const routeSection = SECTION_TITLES[route?.params?.section] ? route.params.section : null;
  const [activeSection, setActiveSection] = useState(routeSection);
  const [lastRouteSection, setLastRouteSection] = useState(routeSection);
  if (routeSection !== lastRouteSection) {
    setLastRouteSection(routeSection);
    setActiveSection(routeSection);
  }

  useEffect(() => {
    if (!navigation?.addListener) return undefined;
    const reset = () => {
      setActiveSection(null);
      navigation?.setParams?.({ section: undefined });
    };
    const unsubBlur = Platform.OS === 'web' ? undefined : navigation.addListener('blur', reset);
    const unsubTabPress = navigation.addListener('tabPress', reset);
    return () => {
      unsubBlur?.();
      unsubTabPress();
    };
  }, [navigation]);

  useEffect(() => {
    if (!activeSection || Platform.OS !== 'android') return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setActiveSection(null);
      return true;
    });
    return () => sub.remove();
  }, [activeSection]);

  const openSection = (section) => {
    Haptics.selectionAsync().catch(() => {});
    setActiveSection(section);
    navigation?.setParams?.({ section });
  };

  const handleBack = () => {
    Haptics.selectionAsync().catch(() => {});
    setActiveSection(null);
    navigation?.setParams?.({ section: undefined });
  };

  const customerCount = `${customers.length} ${customers.length === 1 ? 'customer' : 'customers'}`;
  const gridCards = [
    {
      key: 'menu',
      title: 'Menu',
      subtitle: 'Cakes, prices & categories',
      stat: `${items.length} cakes · ${categories.length} groups`,
      icon: 'gift-outline',
      iconBg: COLORS.primaryLight,
      iconColor: COLORS.primaryDark,
      accessibilityLabel: 'Open Menu management',
    },
    {
      key: 'stock',
      title: 'Stock',
      subtitle: 'Kitchen items & prep usage',
      stat: 'Coming soon',
      icon: 'cube-outline',
      iconBg: COLORS.infoLight,
      iconColor: COLORS.info,
      accessibilityLabel: 'Open Stock management',
    },
    {
      key: 'finance',
      title: 'Finance',
      subtitle: 'Day, week & month collections',
      stat: `₹${Number(stats?.todayRevenue || 0).toLocaleString('en-IN')} today`,
      icon: 'wallet-outline',
      iconBg: COLORS.successLight,
      iconColor: COLORS.success,
      accessibilityLabel: 'Open Finance',
    },
    {
      key: 'customers',
      title: 'Customers',
      subtitle: 'Contacts & order totals',
      stat: customerCount,
      icon: 'people-outline',
      iconBg: COLORS.primaryLight,
      iconColor: COLORS.primaryDark,
      accessibilityLabel: 'Open Customers',
    },
  ];

  const renderGridCard = (card) => (
    <PressableScale
      key={card.key}
      containerStyle={styles.gridItem}
      style={styles.gridCard}
      onPress={() => openSection(card.key)}
      haptic="light"
      accessibilityLabel={card.accessibilityLabel}
    >
      <View style={styles.gridCardTop}>
        <View style={[styles.gridIconBox, { backgroundColor: card.iconBg }]}>
          <Ionicons name={card.icon} size={24} color={card.iconColor} />
        </View>
        <View style={styles.gridArrowPill}>
          <Ionicons name="chevron-forward" size={16} color={COLORS.primary} />
        </View>
      </View>

      <View style={styles.gridTextWrap}>
        <Text style={styles.gridTitle}>{card.title}</Text>
        <Text style={styles.gridSubtitle}>{card.subtitle}</Text>
      </View>

      <View style={styles.gridStatPill}>
        <Text style={styles.gridStatText}>{card.stat}</Text>
      </View>
    </PressableScale>
  );

  return (
    <BlurTargetView ref={blurTargetRef} style={styles.safeArea}>
      <View pointerEvents="none" style={styles.ambientTop} />
      <View pointerEvents="none" style={styles.ambientBottom} />

      {activeSection === 'finance' ? (
        <AnalyticsScreen embedded onBack={handleBack} />
      ) : (
        <>
          <Header />

          {activeSection ? (
            <>
              <View style={styles.subHeader}>
                <PressableScale
                  style={styles.backBtn}
                  onPress={handleBack}
                  haptic="selection"
                  accessibilityLabel="Back to Catalog"
                >
                  <Ionicons name="chevron-back" size={20} color={COLORS.primaryDark} />
                  <Text style={styles.backBtnText}>Back</Text>
                </PressableScale>

                <View style={styles.subHeaderTitleWrap}>
                  <Text style={styles.subHeaderTitle}>
                    {SECTION_TITLES[activeSection] || 'Catalog'}
                  </Text>
                  <Text style={styles.subHeaderMeta}>
                    {activeSection === 'menu'
                      ? `${items.length} ${items.length === 1 ? 'cake' : 'cakes'}`
                      : activeSection === 'customers' ? customerCount : 'Coming soon'}
                  </Text>
                </View>
              </View>

              <View style={{ flex: 1 }}>
                {activeSection === 'menu' ? (
                  <MenuManagementScreen embedded />
                ) : activeSection === 'customers' ? (
                  <CustomersScreen />
                ) : (
                  <CookingFeatureBanner />
                )}
              </View>
            </>
          ) : (
            <ScrollView
              contentContainerStyle={styles.hubContent}
              showsVerticalScrollIndicator={false}
            >
              <View style={styles.hubTitleWrap}>
                <Text style={styles.hubTitle}>Catalog</Text>
                <Text style={styles.hubSubtitle}>
                  Menu, stock, finance and customers
                </Text>
              </View>

              <View style={styles.gridStack}>
                <View style={styles.gridRow}>
                  {renderGridCard(gridCards[0])}
                  {renderGridCard(gridCards[1])}
                </View>
                <View style={styles.gridRow}>
                  {renderGridCard(gridCards[2])}
                  {renderGridCard(gridCards[3])}
                </View>
              </View>
            </ScrollView>
          )}
        </>
      )}
    </BlurTargetView>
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
  subHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingTop: 4,
    paddingBottom: 10,
    gap: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.border,
  },
  backBtn: {
    minHeight: 38,
    paddingHorizontal: 11,
    borderRadius: 19,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    ...SHADOWS.sm,
  },
  backBtnText: {
    ...TYPE.subhead,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  subHeaderTitleWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 8,
  },
  subHeaderTitle: {
    fontFamily: FONTS.display,
    fontSize: 22,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  subHeaderMeta: {
    ...TYPE.caption,
    color: COLORS.textSecondary,
    ...TYPE.tabular,
  },
  hubContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 120,
  },
  hubTitleWrap: {
    marginBottom: 18,
  },
  hubTitle: {
    ...TYPE.largeTitle,
    color: COLORS.textPrimary,
  },
  hubSubtitle: {
    ...TYPE.subhead,
    color: COLORS.textSecondary,
    marginTop: 4,
  },
  gridStack: {
    gap: 12,
  },
  gridRow: {
    flexDirection: 'row',
    gap: 12,
  },
  gridItem: {
    flex: 1,
  },
  gridCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 22,
    padding: 16,
    minHeight: 176,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    justifyContent: 'space-between',
    ...SHADOWS.sm,
  },
  gridCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  gridIconBox: {
    width: 48,
    height: 48,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridArrowPill: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridTextWrap: {
    marginTop: 14,
    marginBottom: 12,
  },
  gridTitle: {
    ...TYPE.title3,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  gridSubtitle: {
    ...TYPE.caption,
    fontWeight: '500',
    color: COLORS.textSecondary,
    marginTop: 3,
  },
  gridStatPill: {
    alignSelf: 'flex-start',
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  gridStatText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primaryDark,
    ...TYPE.tabular,
  },
});
