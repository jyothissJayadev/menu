import { hasFullWorkspace } from '../staffAccess';
// src/navigation/AppNavigator.jsx
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { NavigationContainer } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, concentricRadius, TYPE } from '../theme/colors';
import { useApp } from '../context/AppContext';
import { BlurTargetProvider } from '../context/BlurTargetContext';
import { useAccessibilityPrefs } from '../hooks/useAccessibilityPrefs';
import { useKeyboardVisible } from '../hooks/useKeyboardVisible';
import { LiquidGlassSurface } from '../components/LiquidGlassSurface';
import { createLinking, formatDocumentTitle } from './linking';

import { KitchenScreen } from '../screens/KitchenScreen';
import { OrdersHubScreen } from '../screens/OrdersHubScreen';
import { EditScreen } from '../screens/EditScreen';
import { AccountScreen } from '../screens/AccountScreen';

const Tab = createBottomTabNavigator();

const TAB_BAR_PADDING = 5;
const INNER_PILL_RADIUS = 25;
const OUTER_BAR_RADIUS = concentricRadius(INNER_PILL_RADIUS, TAB_BAR_PADDING);

const TAB_META = {
  Kitchen: { label: 'Kitchen', activeIcon: 'flame', icon: 'flame-outline' },
  Orders: { label: 'Orders', activeIcon: 'receipt', icon: 'receipt-outline' },
  Edit: { label: 'Catalog', activeIcon: 'layers', icon: 'layers-outline' },
  Account: { label: 'Account', activeIcon: 'person-circle', icon: 'person-circle-outline' },
};

const FloatingLiquidTabBar = ({ state, navigation, pendingCount, fullWorkspace }) => {
  const insets = useSafeAreaInsets();
  const { reducedMotion } = useAccessibilityPrefs();
  const keyboardVisible = useKeyboardVisible();
  const [layouts, setLayouts] = useState({});

  const indicatorX = useSharedValue(0);
  const indicatorW = useSharedValue(0);
  const dockVisible = useSharedValue(keyboardVisible ? 0 : 1);

  useEffect(() => {
    dockVisible.set(
      reducedMotion
        ? keyboardVisible
          ? 0
          : 1
        : withTiming(keyboardVisible ? 0 : 1, {
            duration: keyboardVisible ? 110 : 180,
            reduceMotion: ReduceMotion.System,
          })
    );
  }, [keyboardVisible, reducedMotion, dockVisible]);

  const dockAnimStyle = useAnimatedStyle(() => ({
    opacity: dockVisible.get(),
    transform: [{ translateY: (1 - dockVisible.get()) * 24 }],
  }));

  const activeRoute = state.routes[state.index];
  const activeKey = activeRoute?.key;

  useEffect(() => {
    const activeLayout = layouts[activeKey];
    if (!activeLayout) return;

    if (reducedMotion || indicatorW.get() === 0) {
      indicatorX.set(activeLayout.x);
      indicatorW.set(activeLayout.width);
      return;
    }

    indicatorX.set(
      withSpring(activeLayout.x, {
        duration: 280,
        dampingRatio: 0.86,
        reduceMotion: ReduceMotion.System,
      })
    );
    indicatorW.set(
      withSpring(activeLayout.width, {
        duration: 280,
        dampingRatio: 0.86,
        reduceMotion: ReduceMotion.System,
      })
    );
  }, [activeKey, layouts, reducedMotion, indicatorX, indicatorW]);

  const indicatorStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: indicatorX.get() }],
    width: indicatorW.get(),
    opacity: indicatorW.get() > 0 ? 1 : 0,
  }));

  const bottomOffset = Math.max(insets.bottom, 12);

  return (
    <Animated.View
      pointerEvents={keyboardVisible ? 'none' : 'box-none'}
      style={[styles.floatingDockWrap, { bottom: bottomOffset }, dockAnimStyle]}
    >
      <LiquidGlassSurface
        radius={OUTER_BAR_RADIUS}
        intensity={78}
        tone="light"
        style={styles.barShell}
        contentStyle={styles.barInner}
      >
        <View style={styles.tabsRow}>
          {/* Sliding Liquid Glass active pill */}
          <Animated.View
            pointerEvents="none"
            style={[styles.activePill, indicatorStyle]}
          />

          {state.routes.map((route, index) => {
            const isFocused = state.index === index;
            const meta = route.name === 'Kitchen' && !fullWorkspace
              ? { label: 'Chiller', activeIcon: 'snow', icon: 'snow-outline' }
              : TAB_META[route.name] || {
              label: route.name,
              activeIcon: 'ellipse',
              icon: 'ellipse-outline',
            };
            const showBadge = route.name === 'Orders' && pendingCount > 0;

            const handlePress = () => {
              const event = navigation.emit({
                type: 'tabPress',
                target: route.key,
                canPreventDefault: true,
              });
              if (!isFocused && !event.defaultPrevented) {
                Haptics.selectionAsync().catch(() => {});
                navigation.navigate(route.name);
              }
            };

            const handleLongPress = () => {
              navigation.emit({
                type: 'tabLongPress',
                target: route.key,
              });
            };

            return (
              <Pressable
                key={route.key}
                onLayout={(e) => {
                  const { x, width } = e.nativeEvent.layout;
                  setLayouts((prev) => {
                    const prevLayout = prev[route.key];
                    if (prevLayout && prevLayout.x === x && prevLayout.width === width) {
                      return prev;
                    }
                    return { ...prev, [route.key]: { x, width } };
                  });
                }}
                onPress={handlePress}
                onLongPress={handleLongPress}
                accessibilityRole="tab"
                accessibilityState={{ selected: isFocused }}
                accessibilityLabel={
                  showBadge ? `${meta.label}, ${pendingCount} pending` : meta.label
                }
                pressRetentionOffset={16}
                style={styles.tabBtn}
              >
                <View style={styles.iconBox}>
                  <Ionicons
                    name={isFocused ? meta.activeIcon : meta.icon}
                    size={21}
                    color={isFocused ? COLORS.primary : COLORS.textSecondary}
                  />
                  {showBadge && (
                    <View style={styles.badge}>
                      <Text style={styles.badgeText}>
                        {pendingCount > 99 ? '99+' : pendingCount}
                      </Text>
                    </View>
                  )}
                </View>
                <Text
                  numberOfLines={1}
                  style={[styles.tabLabel, isFocused && styles.tabLabelActive]}
                >
                  {meta.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </LiquidGlassSurface>
    </Animated.View>
  );
};

export const AppNavigator = () => {
  const { stats, currentUser } = useApp();
  const fullWorkspace = hasFullWorkspace(currentUser?.role);
  const linking = useMemo(() => createLinking(fullWorkspace), [fullWorkspace]);
  const documentTitle = useMemo(
    () => ({ formatter: (options, route) => formatDocumentTitle(options, route, fullWorkspace) }),
    [fullWorkspace]
  );

  return (
    <BlurTargetProvider>
      <NavigationContainer linking={linking} documentTitle={documentTitle}>
        <Tab.Navigator
          tabBar={(props) => (
            <FloatingLiquidTabBar {...props} fullWorkspace={fullWorkspace} pendingCount={stats.activeOrderCount} />
          )}
          screenOptions={{
            headerShown: false,
            animation: 'none',
          }}
        >
          <Tab.Screen name="Orders" component={OrdersHubScreen} />
          <Tab.Screen name="Kitchen" component={KitchenScreen} />
          {fullWorkspace && <Tab.Screen name="Edit" component={EditScreen} />}
          <Tab.Screen name="Account" component={AccountScreen} />
        </Tab.Navigator>
      </NavigationContainer>
    </BlurTargetProvider>
  );
};

const styles = StyleSheet.create({
  floatingDockWrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    alignItems: 'center',
    zIndex: 50,
  },
  barShell: {
    width: '100%',
    maxWidth: 420,
  },
  barInner: {
    padding: TAB_BAR_PADDING,
  },
  tabsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    position: 'relative',
  },
  activePill: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    borderRadius: INNER_PILL_RADIUS,
    backgroundColor: 'rgba(62, 15, 141, 0.11)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.75)',
  },
  tabBtn: {
    flex: 1,
    minHeight: 50,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    borderRadius: INNER_PILL_RADIUS,
    gap: 2,
    zIndex: 1,
  },
  iconBox: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    width: 28,
    height: 24,
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -10,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 5,
    borderRadius: 9,
    backgroundColor: COLORS.primary,
    borderWidth: 1.5,
    borderColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    ...TYPE.tabular,
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.textWhite,
  },
  tabLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textSecondary,
    letterSpacing: 0.1,
  },
  tabLabelActive: {
    fontWeight: '700',
    color: COLORS.primary,
  },
});
