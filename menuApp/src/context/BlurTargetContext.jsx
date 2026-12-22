// src/context/BlurTargetContext.jsx
import React, { createContext, useContext, useLayoutEffect, useRef, useState } from 'react';
import { useIsFocused } from '@react-navigation/native';

const BlurTargetContext = createContext({
  activeTargetRef: null,
  setActiveTargetRef: () => {},
});

export const BlurTargetProvider = ({ children }) => {
  const [activeTargetRef, setActiveTargetRef] = useState(null);

  return (
    <BlurTargetContext.Provider value={{ activeTargetRef, setActiveTargetRef }}>
      {children}
    </BlurTargetContext.Provider>
  );
};

export const useBlurTarget = () => useContext(BlurTargetContext);

/**
 * Registers a screen's BlurTargetView ref with the floating tab bar whenever
 * this screen is focused.
 */
export const useScreenBlurTarget = (enabled = true) => {
  const ref = useRef(null);
  const isFocused = useIsFocused();
  const { setActiveTargetRef } = useBlurTarget();

  useLayoutEffect(() => {
    if (!isFocused || !enabled) return;
    setActiveTargetRef(ref);
    return () => setActiveTargetRef(current => current === ref ? null : current);
  }, [isFocused, enabled, setActiveTargetRef]);

  return ref;
};
