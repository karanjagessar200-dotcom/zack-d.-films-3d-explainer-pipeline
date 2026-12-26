import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { FPS, popAt, ramp, SECTIONS } from "../timeline";
import { getState } from "../state";
import { FONT_FAMILY } from "../fonts";

const RED = "#EF4444";
const AMBER = "#F97316";
const CYAN = "#38BDF8";

/**
 * "AIRWAY OPEN" gauge, top-centre inside the safe zone. It stays on (and blinking red) while we are
 * down at the thigh, so the stakes never leave the screen; it climbs back to ~95 % in the relief.
 */
export const Meters: React.FC = () => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const s = getState(frame);

  const show = 1 - ramp(t, SECTIONS.stage3.end + 0.05, SECTIONS.stage3.end + 0.35);
  if (show <= 0.001) return null;
  const pop = Math.min(1, popAt(frame, -0.12));

  const pct = s.airwayPct;
  const color = pct >= 70 ? CYAN : pct >= 35 ? AMBER : RED;
  const critical = pct < 25;
  const blink = critical ? (Math.floor(frame / 14) % 2 === 0 ? 1 : 0.5) : 1;
  const status =
    s.trend === "closing" ? "CLOSING" : s.trend === "opening" ? "OPENING" : critical ? "CRITICAL" : pct > 85 ? "OPEN" : "NARROWED";
  const W = 470;

  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <div
        style={{
          position: "absolute",
          left: 540 - W / 2,
          top: 286,
          width: W,
          height: 112,
          boxSizing: "border-box",
          padding: "12px 22px 14px",
          borderRadius: 20,
          background: "rgba(8, 12, 22, 0.84)",
          border: `4px solid ${color}`,
          boxShadow: `0 0 ${18 + 16 * s.beat * (critical ? 1 : 0)}px ${color}77`,
          fontFamily: FONT_FAMILY,
          color: "#FFFFFF",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          opacity: show,
          scale: interpolate(pop, [0, 1], [0.7, 1]),
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span style={{ fontWeight: 800, fontSize: 28, letterSpacing: 3, color: "#CBD5E1" }}>AIRWAY OPEN</span>
          <span style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <span style={{ fontWeight: 900, fontSize: 44, color, opacity: blink, fontVariantNumeric: "tabular-nums" }}>{pct}%</span>
            <span
              style={{
                fontWeight: 900,
                fontSize: 20,
                letterSpacing: 1.5,
                color: "#0B1020",
                background: color,
                borderRadius: 8,
                padding: "4px 10px",
                opacity: blink,
              }}
            >
              {status}
            </span>
          </span>
        </div>
        <div style={{ height: 14, borderRadius: 7, background: "rgba(255,255,255,0.14)", overflow: "hidden" }}>
          <div style={{ width: `${pct}%`, height: "100%", background: color, boxShadow: `0 0 14px ${color}` }} />
        </div>
      </div>
    </AbsoluteFill>
  );
};
