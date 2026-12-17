// src/hooks/useAccessibilityPrefs.js
import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

/**
 * Tracks system Reduce Motion and Reduce Transparency preferences so
 * animations and Liquid Glass surfaces degrade gracefully.
 */
export function useAccessibilityPrefs() {
  const reducedMotion = useReducedMotion();
  const [reduceTransparency, setReduceTransparency] = useState(false);

  useEffect(() => {
    let mounted = true;

    if (typeof AccessibilityInfo?.isReduceTransparencyEnabled === 'function') {
      AccessibilityInfo.isReduceTransparencyEnabled()
        .then((enabled) => {
          if (mounted) setReduceTransparency(Boolean(enabled));
        })
        .catch(() => {});
    }

    const sub =
      typeof AccessibilityInfo?.addEventListener === 'function'
        ? AccessibilityInfo.addEventListener('reduceTransparencyChanged', (enabled) => {
            if (mounted) setReduceTransparency(Boolean(enabled));
          })
        : null;

    return () => {
      mounted = false;
      sub?.remove?.();
    };
  }, []);

  return {
    reducedMotion: Boolean(reducedMotion),
    reduceTransparency,
  };
}
