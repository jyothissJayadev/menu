// webMenu/src/components/LavinoLoadingScreen.jsx
import React from "react";

export const LavinoLoadingScreen = ({
  subtitle = "CAKE STUDIO • CHERUPUZHA",
}) => {
  return (
    <div
      className="min-h-screen bg-primary relative flex flex-col items-center justify-center p-6 overflow-hidden select-none"
      role="status"
      aria-label="Loading Lavino"
    >
      {/* Subtle layered plum glow */}
      <div className="pointer-events-none absolute -top-28 -right-24 w-80 h-80 rounded-full bg-accent/25 blur-2xl" />
      <div className="pointer-events-none absolute -bottom-32 -left-24 w-96 h-96 rounded-full bg-primary-dark/65 blur-2xl" />

      <div className="relative z-10 flex flex-col items-center text-center animate-in fade-in">
        {/* Animated Bold L Emblem */}
        <div className="relative w-28 h-28 flex items-center justify-center mb-6">
          <span className="lavino-pulse-ring absolute w-24 h-24 rounded-[26px] border-2 border-[#B68A4A] bg-white/10" />
          <div className="relative w-23 h-23 rounded-[24px] bg-primary-dark border-2 border-[#B68A4A] shadow-[0_12px_28px_rgba(0,0,0,0.28)] flex items-center justify-center">
            <span className="text-5xl font-black text-white leading-none">
              L
            </span>
          </div>
        </div>

        {/* Brand Wordmark */}
        <h1
          className="text-3xl sm:text-4xl font-bold text-white tracking-[0.22em]"
          style={{ fontFamily: 'Georgia, "Times New Roman", serif' }}
        >
          LAVINO
        </h1>
        <p className="mt-2 text-[11px] font-semibold text-primary-border tracking-[0.18em] uppercase">
          {subtitle}
        </p>

        {/* Staggered Loading Dots */}
        <div className="flex items-center gap-2.5 mt-8">
          <span
            className="lavino-dot w-2 h-2 rounded-full bg-white"
            style={{ animationDelay: "0ms" }}
          />
          <span
            className="lavino-dot w-2 h-2 rounded-full bg-white"
            style={{ animationDelay: "180ms" }}
          />
          <span
            className="lavino-dot w-2 h-2 rounded-full bg-white"
            style={{ animationDelay: "360ms" }}
          />
        </div>
      </div>
    </div>
  );
};
