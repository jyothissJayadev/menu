import { canViewOrderHistory } from '../staffAccess';
import { inShop, isActiveOrder } from '../productionBoard';
// src/screens/OrdersHubScreen.jsx
import React, { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { BlurTargetView } from 'expo-blur';
import { COLORS, concentricRadius, TYPE } from '../theme/colors';
import { useApp } from '../context/AppContext';
import { useScreenBlurTarget } from '../context/BlurTargetContext';
import { useAccessibilityPrefs } from '../hooks/useAccessibilityPrefs';
import { Header } from '../components/Header';
import { LiquidGlassSurface } from '../components/LiquidGlassSurface';
import { OrdersScreen } from './OrdersScreen';
import { HistoryScreen } from './HistoryScreen';

const ORDER_SEGMENTS = [
  { key: 'orders', label: 'Orders', icon: 'receipt-outline', activeIcon: 'receipt' },
  { key: 'history', label: 'History', icon: 'archive-outline', activeIcon: 'archive' },
];

const SEGMENT_PADDING = 4;
const INNER_SEGMENT_RADIUS = 16;
const OUTER_SEGMENT_RADIUS = concentricRadius(INNER_SEGMENT_RADIUS, SEGMENT_PADDING);

export const OrdersHubScreen = ({ route, navigation }) => {
  const { orders, orderShop, currentUser } = useApp();
  const historyBlocked = !canViewOrderHistory(currentUser?.role);
  const activeOrderCount = orders.filter(order => isActiveOrder(order) && inShop(order, orderShop)).length;
  const { reducedMotion } = useAccessibilityPrefs();
  const blurTargetRef = useScreenBlurTarget();
  const routeSection = route?.params?.section === 'history' ? 'history' : 'orders';
  const [section, setActiveSection] = useState(routeSection);
  const [lastRouteSection, setLastRouteSection] = useState(routeSection);
  if (routeSection !== lastRouteSection) {
    setLastRouteSection(routeSection);
    setActiveSection(routeSection);
  }
  const activeSection = historyBlocked || route.params?.orderId ? 'orders' : section;
  const selectSection = (next) => {
    setActiveSection(next);
    navigation?.setParams?.({ section: next === 'history' ? 'history' : undefined });
  };
  useEffect(() => {
    if (!navigation?.addListener) return undefined;
    const reset = () => {
      setActiveSection('orders');
      navigation?.setParams?.({ section: undefined });
    };
    const unsubBlur = Platform.OS === 'web' ? undefined : navigation.addListener('blur', reset);
    const unsubTabPress = navigation.addListener('tabPress', reset);
    return () => {
      unsubBlur?.();
      unsubTabPress();
    };
  }, [navigation]);
  const [layouts, setLayouts] = useState({});

  const pillX = useSharedValue(0);
  const pillW = useSharedValue(0);

  useEffect(() => {
    const activeLayout = layouts[activeSection];
    if (!activeLayout) return;

    if (reducedMotion || pillW.get() === 0) {
      pillX.set(activeLayout.x);
      pillW.set(activeLayout.width);
      return;
    }

    pillX.set(
      withSpring(activeLayout.x, {
        duration: 250,
        dampingRatio: 0.88,
        reduceMotion: ReduceMotion.System,
      })
    );
    pillW.set(
      withSpring(activeLayout.width, {
        duration: 250,
        dampingRatio: 0.88,
        reduceMotion: ReduceMotion.System,
      })
    );
  }, [activeSection, layouts, reducedMotion, pillX, pillW]);

  const pillStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: pillX.get() }],
    width: pillW.get(),
    opacity: pillW.get() > 0 ? 1 : 0,
  }));

  return (
    <BlurTargetView ref={blurTargetRef} style={styles.root}>
      {/* Ambient studio washes so Liquid Glass chrome refracts soft depth */}
      <View pointerEvents="none" style={styles.ambientTop} />
      <View pointerEvents="none" style={styles.ambientBottom} />

      <Header />

      {/* Floating Liquid Glass Segmented Switcher */}
      {!historyBlocked && <View style={styles.segmentWrap}>
        <LiquidGlassSurface
          radius={OUTER_SEGMENT_RADIUS}
          intensity={64}
          tone="light"
          blurTarget={null}
          contentStyle={styles.segmentInner}
        >
          <View style={styles.segmentBar}>
            <Animated.View pointerEvents="none" style={[styles.activePill, pillStyle]} />

            {ORDER_SEGMENTS.map((seg) => {
              const active = activeSection === seg.key;
              const showPendingBadge = seg.key === 'orders' && activeOrderCount > 0;
              return (
                <Pressable
                  key={seg.key}
                  onLayout={(e) => {
                    const { x, width } = e.nativeEvent.layout;
                    setLayouts((prev) => {
                      const prevL = prev[seg.key];
                      if (prevL && prevL.x === x && prevL.width === width) return prev;
                      return { ...prev, [seg.key]: { x, width } };
                    });
                  }}
                  style={styles.segmentBtn}
                  onPress={() => {
                    if (activeSection !== seg.key) {
                      Haptics.selectionAsync().catch(() => {});
                      selectSection(seg.key);
                    }
                  }}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                >
                  <Ionicons
                    name={active ? seg.activeIcon : seg.icon}
                    size={15}
                    color={active ? COLORS.textWhite : COLORS.textSecondary}
                  />
                  <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
                    {seg.label}
                  </Text>
                  {showPendingBadge && (
                    <View style={[styles.pendingPill, active && styles.pendingPillActive]}>
                      <Text style={[styles.pendingPillText, active && styles.pendingPillTextActive]}>
                        {activeOrderCount}
                      </Text>
                    </View>
                  )}
                </Pressable>
              );
            })}
          </View>
        </LiquidGlassSurface>
      </View>}

      <View style={styles.contentWrap}>
        {activeSection === 'orders' ? (
          <OrdersScreen embedded openId={route.params?.orderId} navigation={navigation} />
        ) : (
          <HistoryScreen embedded />
        )}
      </View>
    </BlurTargetView>
  );
};

const styles = StyleSheet.create({
  root: {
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
    paddingBottom: 6,
  },
  segmentInner: {
    padding: SEGMENT_PADDING,
  },
  segmentBar: {
    flexDirection: 'row',
    position: 'relative',
    alignItems: 'center',
  },
  activePill: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    borderRadius: INNER_SEGMENT_RADIUS,
    backgroundColor: COLORS.primary,
    borderWidth: 1,
    borderColor: COLORS.primaryDark,
    ...Platform.select({
      ios: {
        shadowColor: COLORS.primaryDark,
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.22,
        shadowRadius: 6,
      },
      default: {
        boxShadow: '0 2px 6px rgba(40, 9, 93, 0.22)',
      },
    }),
  },
  segmentBtn: {
    flex: 1,
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: INNER_SEGMENT_RADIUS,
    gap: 5,
    zIndex: 1,
  },
  segmentText: {
    ...TYPE.caption,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  segmentTextActive: {
    color: COLORS.textWhite,
    fontWeight: '700',
  },
  pendingPill: {
    backgroundColor: COLORS.primaryLight,
    borderRadius: 9,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pendingPillActive: {
    backgroundColor: COLORS.textWhite,
  },
  pendingPillText: {
    ...TYPE.tabular,
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  pendingPillTextActive: {
    color: COLORS.primaryDark,
  },
  contentWrap: {
    flex: 1,
  },
});
