import React from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from "remotion";
import { FPS, popAt, ramp, SECTIONS } from "../timeline";
import { FONT_FAMILY } from "../fonts";

/** When the badge appears: just after the last word, once the captions have cleared. */
export const SUBSCRIBE_AT = SECTIONS.stage3.end + 0.3;

const Bell: React.FC = () => (
  <svg width={38} height={38} viewBox="0 0 24 24" fill="#FFFFFF">
    <path d="M12 2.5c.6 0 1 .4 1 1v.7a6 6 0 0 1 5 5.9v3.4l1.6 2.6c.4.7-.1 1.4-.9 1.4H5.3c-.8 0-1.3-.7-.9-1.4L6 13.5v-3.4a6 6 0 0 1 5-5.9v-.7c0-.6.4-1 1-1z" />
    <path d="M9.6 18.6h4.8a2.4 2.4 0 0 1-4.8 0z" />
  </svg>
);

/** Subtle subscribe pill in the lower safe zone (the caption band is empty by now). */
export const Subscribe: React.FC = () => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  if (t < SUBSCRIBE_AT) return null;
  const pop = popAt(frame, SUBSCRIBE_AT);
  const breathe = 1 + 0.022 * Math.sin((t - SUBSCRIBE_AT) * 4.2) * ramp(t, SUBSCRIBE_AT + 0.5, SUBSCRIBE_AT + 0.9);
  const shine = ramp(t, SUBSCRIBE_AT + 0.55, SUBSCRIBE_AT + 1.3, Easing.inOut(Easing.quad));
  const ring = ramp(t, SUBSCRIBE_AT + 0.05, SUBSCRIBE_AT + 0.6, Easing.out(Easing.quad));
  const W = 430;
  const H = 104;

  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <div
        style={{
          position: "absolute",
          left: 540 - W / 2,
          top: 1250,
          width: W,
          height: H,
          borderRadius: H / 2,
          boxSizing: "border-box",
          padding: "0 34px 0 18px",
          display: "flex",
          alignItems: "center",
          gap: 22,
          background: "rgba(10, 14, 24, 0.8)",
          border: "3px solid rgba(255,255,255,0.18)",
          boxShadow: "0 12px 32px rgba(0,0,0,0.45), 0 0 26px rgba(56,189,248,0.18)",
          overflow: "hidden",
          opacity: interpolate(pop, [0, 0.4], [0, 1], { extrapolateRight: "clamp" }),
          scale: interpolate(pop, [0, 1], [0.6, 1]) * breathe,
          translate: `0px ${interpolate(pop, [0, 1], [30, 0])}px`,
        }}
      >
        <div
          style={{
            width: 70,
            height: 70,
            borderRadius: 20,
            background: "#EF4444",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            boxShadow: `0 0 0 ${10 * ring}px rgba(239,68,68,${0.35 * (1 - ring)})`,
          }}
        >
          <Bell />
        </div>
        <span style={{ fontFamily: FONT_FAMILY, fontWeight: 900, fontSize: 46, letterSpacing: 2, color: "#FFFFFF" }}>SUBSCRIBE</span>
        {/* one soft shine sweep */}
        <div
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            width: 90,
            left: interpolate(shine, [0, 1], [-140, W + 40]),
            background: "linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.22) 50%, rgba(255,255,255,0) 100%)",
            transform: "skewX(-18deg)",
          }}
        />
      </div>
    </AbsoluteFill>
  );
};
