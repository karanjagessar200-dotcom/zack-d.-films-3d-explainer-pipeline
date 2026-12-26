import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { cue, FPS, popAt, ramp, SECTIONS } from "../timeline";
import { getState } from "../state";
import { FONT_FAMILY } from "../fonts";

const chipBase: React.CSSProperties = {
  position: "absolute",
  top: 284,
  height: 108,
  borderRadius: 18,
  background: "rgba(8, 12, 22, 0.84)",
  fontFamily: FONT_FAMILY,
  color: "#FFFFFF",
  padding: "14px 20px",
  boxSizing: "border-box",
  display: "flex",
  flexDirection: "column",
  justifyContent: "space-between",
};

const Bar: React.FC<{ value: number; color: string }> = ({ value, color }) => (
  <div style={{ height: 14, borderRadius: 7, background: "rgba(255,255,255,0.14)", overflow: "hidden" }}>
    <div style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%`, height: "100%", background: color, boxShadow: `0 0 14px ${color}` }} />
  </div>
);

/** Top-left status chips (inside the safe zone, clear of the status bar). */
export const Meters: React.FC = () => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const s = getState(frame);

  // ---- blood O2 ----
  const o2In = popAt(frame, cue("oxygen") - 0.4);
  const o2Color = s.o2 > 90 ? "#38BDF8" : s.o2 > 75 ? "#FACC15" : "#EF4444";
  const o2Show = s.o2Visible;

  // ---- 4-minute clock ----
  const clockShow = ramp(t, cue("fourMinutes") - 0.1, cue("fourMinutes") + 0.1) * (1 - ramp(t, SECTIONS.stage2.start - 0.2, SECTIONS.stage2.start));
  const clockIn = popAt(frame, cue("fourMinutes") - 0.1);
  const tick = (frame % 30) < 15 ? 1 : 0.55;

  // ---- lung pressure ----
  const pShow = ramp(t, cue("squeezed") - 0.3, cue("squeezed")) * (1 - ramp(t, cue("launching") + 0.5, cue("launching") + 0.9));
  const pIn = popAt(frame, cue("squeezed") - 0.3);
  const pColor = s.pressure < 0.5 ? "#F97316" : "#EF4444";

  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      {o2Show > 0.01 ? (
        <div
          style={{
            ...chipBase,
            left: 150,
            width: 330,
            border: `4px solid ${o2Color}`,
            boxShadow: `0 0 26px ${o2Color}55`,
            opacity: o2Show,
            scale: interpolate(o2In, [0, 1], [0.7, 1]),
            transformOrigin: "left top",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
            <span style={{ fontWeight: 800, fontSize: 28, letterSpacing: 1.5, opacity: 0.85 }}>BLOOD O₂</span>
            <span style={{ fontWeight: 900, fontSize: 44, color: o2Color, fontVariantNumeric: "tabular-nums" }}>{Math.round(s.o2)}%</span>
          </div>
          <Bar value={(s.o2 - 40) / 60} color={o2Color} />
        </div>
      ) : null}

      {clockShow > 0.01 ? (
        <div
          style={{
            ...chipBase,
            left: 500,
            width: 250,
            border: "4px solid #EF4444",
            boxShadow: "0 0 26px #EF444466",
            opacity: clockShow,
            scale: interpolate(clockIn, [0, 1], [0.7, 1]),
            transformOrigin: "left top",
            flexDirection: "row",
            alignItems: "center",
            gap: 16,
          }}
        >
          <svg width={56} height={56} viewBox="0 0 56 56">
            <circle cx={28} cy={28} r={24} fill="none" stroke="#EF4444" strokeWidth={5} />
            <line
              x1={28}
              y1={28}
              x2={28 + 15 * Math.sin(frame * 0.12)}
              y2={28 - 15 * Math.cos(frame * 0.12)}
              stroke="#FFFFFF"
              strokeWidth={5}
              strokeLinecap="round"
            />
          </svg>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <span style={{ fontWeight: 900, fontSize: 40, lineHeight: 1, opacity: tick }}>4 MIN</span>
            <span style={{ fontWeight: 800, fontSize: 22, letterSpacing: 1.5, color: "#FCA5A5" }}>TO DAMAGE</span>
          </div>
        </div>
      ) : null}

      {pShow > 0.01 ? (
        <div
          style={{
            ...chipBase,
            left: 150,
            width: 360,
            border: `4px solid ${pColor}`,
            boxShadow: `0 0 26px ${pColor}66`,
            opacity: pShow,
            scale: interpolate(pIn, [0, 1], [0.7, 1]),
            transformOrigin: "left top",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
            <span style={{ fontWeight: 800, fontSize: 28, letterSpacing: 1.5, opacity: 0.85 }}>LUNG PRESSURE</span>
            <span style={{ fontWeight: 900, fontSize: 30, color: pColor }}>{s.pressure > 0.85 ? "MAX" : s.pressure > 0.45 ? "HIGH" : "RISING"}</span>
          </div>
          <Bar value={s.pressure} color={pColor} />
        </div>
      ) : null}
    </AbsoluteFill>
  );
};
