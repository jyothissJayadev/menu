// src/components/LiquidGlassSurface.jsx
import React, { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { COLORS, SHADOWS } from '../theme/colors';
import { useAccessibilityPrefs } from '../hooks/useAccessibilityPrefs';
import { useBlurTarget } from '../context/BlurTargetContext';

/**
 * Apple Liquid Glass floating material surface.
 * Use strictly for floating navigation and chrome (tab bars, floating toolbars,
 * filter chips, action controls, and modal sheets) — never inside dense list rows.
 */
export const LiquidGlassSurface = ({
  children,
  style,
  contentStyle,
  radius = 24,
  intensity = 62,
  tone = 'light',
  elevated = true,
  blurTarget: explicitBlurTarget,
  modalSurface = false,
  tintColor,
}) => {
  const { reduceTransparency } = useAccessibilityPrefs();
  const { activeTargetRef } = useBlurTarget();
  const resolvedBlurTarget =
    explicitBlurTarget !== undefined ? explicitBlurTarget : activeTargetRef;

  const isDark = tone === 'dark';
  const isAndroid = Platform.OS === 'android';
  const targetNode = resolvedBlurTarget?.current ?? null;
  const canBlur =
    !modalSurface && (!isAndroid || (Platform.Version >= 31 && Boolean(resolvedBlurTarget)));
  const [armedTarget, setArmedTarget] = useState(null);

  useEffect(() => {
    // Re-arm expo-blur after BlurView attaches blurTargetId so Android enables
    // live backdrop blur instead of staying on its flat fallback tint.
    const currentNode = resolvedBlurTarget?.current ?? null;
    if (!isAndroid || !canBlur || !currentNode) {
      return;
    }

    let cancelled = false;
    const frame = requestAnimationFrame(() => {
      if (!cancelled) {
        setArmedTarget(currentNode);
      }
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
    };
  }, [isAndroid, canBlur, resolvedBlurTarget, targetNode]);

  const androidBlurMethod =
    isAndroid && canBlur && targetNode && armedTarget === targetNode
      ? 'dimezisBlurViewSdk31Plus'
      : 'none';

  const innerRadius = Math.max(0, radius - styles.outer.borderWidth);

  const outerBorderColor = isDark
    ? COLORS.glass.outerBorderDark
    : COLORS.glass.outerBorderLight;
  const innerRimColor = isDark
    ? COLORS.glass.innerRimDark
    : COLORS.glass.innerRimLight;
  const tintOverlayColor = tintColor
    ? tintColor
    : isDark
    ? COLORS.glass.darkTintBg
    : modalSurface
    ? COLORS.glass.modalTintBg
    : !canBlur
    ? COLORS.glass.chromeTintBg
    : COLORS.glass.lightTintBg;
  const solidBgColor = isDark
    ? COLORS.glass.solidDarkBg
    : COLORS.glass.solidLightBg;
  const blurTint = isDark
    ? 'systemUltraThinMaterialDark'
    : Platform.OS === 'ios'
    ? 'systemUltraThinMaterialLight'
    : 'default';

  return (
    <View
      style={[
        styles.outer,
        {
          borderRadius: radius,
          borderColor: outerBorderColor,
        },
        elevated && SHADOWS.glass,
        modalSurface && styles.shrinkable,
        style,
      ]}
    >
      <View style={[styles.clipWrap, modalSurface && styles.shrinkable, { borderRadius: innerRadius }]}>
        {reduceTransparency ? (
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: solidBgColor, borderRadius: innerRadius },
            ]}
          />
        ) : (
          <>
            {canBlur && (
              <BlurView
                pointerEvents="none"
                tint={blurTint}
                intensity={intensity}
                blurTarget={resolvedBlurTarget || undefined}
                blurMethod={isAndroid ? androidBlurMethod : undefined}
                style={[StyleSheet.absoluteFill, { borderRadius: innerRadius }]}
              />
            )}
            <View
              pointerEvents="none"
              style={[
                StyleSheet.absoluteFill,
                { backgroundColor: tintOverlayColor, borderRadius: innerRadius },
              ]}
            />
          </>
        )}

        {!reduceTransparency && (
          <>
            <View
              pointerEvents="none"
              style={[
                StyleSheet.absoluteFill,
                { borderRadius: innerRadius },
                isDark ? styles.darkGloss : styles.lightGloss,
              ]}
            />
            <View
              pointerEvents="none"
              style={[
                StyleSheet.absoluteFill,
                styles.innerRim,
                { borderRadius: innerRadius, borderColor: innerRimColor },
              ]}
            />
          </>
        )}

        <View style={[styles.contentLayer, modalSurface && styles.shrinkable, contentStyle]}>{children}</View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  outer: {
    borderWidth: 1,
    backgroundColor: 'transparent',
  },
  clipWrap: {
    overflow: 'hidden',
    position: 'relative',
  },
  lightGloss: {
    backgroundImage:
      'linear-gradient(180deg, rgba(255,255,255,0.34) 0%, rgba(255,255,255,0.08) 48%, rgba(255,255,255,0) 100%)',
  },
  darkGloss: {
    backgroundImage:
      'linear-gradient(180deg, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0.04) 50%, rgba(255,255,255,0) 100%)',
  },
  innerRim: {
    borderWidth: 1,
  },
  contentLayer: {
    zIndex: 2,
  },
  shrinkable: {
    flexShrink: 1,
  },
});
