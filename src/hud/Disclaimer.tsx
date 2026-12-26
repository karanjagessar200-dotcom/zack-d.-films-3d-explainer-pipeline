import React from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from "remotion";
import { DURATION_SECONDS, FPS, popAt, ramp } from "../timeline";
import { FONT_FAMILY } from "../fonts";

/** Safety card in the final second: what to do after using an auto-injector. */
export const DISCLAIMER_AT = DURATION_SECONDS - 1.0;

const RED = "#EF4444";

/** Handset icon (Material Icons "call", Apache-2.0). */
const Phone: React.FC = () => (
  <svg width={42} height={42} viewBox="0 0 24 24" fill="#FFFFFF">
    <path d="M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z" />
  </svg>
);

/**
 * "ALWAYS CALL 112" card, stacked just above the subscribe pill in the lower safe zone (140–940 × ≤1460).
 * The big line reads in well under a second; the small line gives the context.
 */
export const Disclaimer: React.FC = () => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  if (t < DISCLAIMER_AT) return null;
  const pop = popAt(frame, DISCLAIMER_AT);
  // one urgent pulse from the icon, then a steady glow
  const ring = ramp(t, DISCLAIMER_AT + 0.08, DISCLAIMER_AT + 0.65, Easing.out(Easing.quad));

  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <div
        style={{
          position: "absolute",
          left: 140,
          width: 800,
          top: 1040,
          height: 186, // card bottom sits 24 px above the subscribe pill (top 1250)
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "center",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 24,
            padding: "18px 30px",
            background: "rgba(8, 12, 22, 0.9)",
            border: `4px solid ${RED}`,
            borderRadius: 22,
            boxShadow: `0 0 30px rgba(239,68,68,0.45), 0 12px 30px rgba(0,0,0,0.55)`,
            fontFamily: FONT_FAMILY,
            fontWeight: 900,
            whiteSpace: "nowrap",
            opacity: interpolate(pop, [0, 0.35], [0, 1], { extrapolateRight: "clamp" }),
            scale: interpolate(pop, [0, 1], [0.7, 1]),
            translate: `0px ${interpolate(pop, [0, 1], [24, 0])}px`,
            transformOrigin: "center bottom",
          }}
        >
          <div
            style={{
              width: 76,
              height: 76,
              flexShrink: 0,
              borderRadius: 20,
              background: RED,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              boxShadow: `0 0 0 ${14 * ring}px rgba(239,68,68,${0.4 * (1 - ring)}), 0 0 18px rgba(239,68,68,0.6)`,
            }}
          >
            <Phone />
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <span style={{ fontSize: 28, letterSpacing: 1.5, color: "#CBD5E1", lineHeight: 1.15 }}>AFTER USING AN AUTO-INJECTOR</span>
            <span style={{ fontSize: 64, color: "#FFFFFF", lineHeight: 1.05 }}>
              ALWAYS CALL <span style={{ color: RED, textShadow: "0 0 18px rgba(239,68,68,0.55)" }}>112</span>
            </span>
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};
