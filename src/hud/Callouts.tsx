import React from "react";
import * as THREE from "three";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { cue, CueId, FPS, popAt, ramp, SECTIONS } from "../timeline";
import { AnimState, getState, T_CUT, T_IN, T_OUT, T_TRIGGER } from "../state";
import { projectToScreen } from "../three/camera";
import { BOLUS_C, epiPoint, FACE_X, lumenRadius, T, THIGH, TRACHEA, VESSEL, WEDGE } from "../three/paths";
import { FONT_FAMILY } from "../fonts";

/** Shorts safe zone (px) – callout badges are clamped inside it, below the meter and above the caption band. */
const SAFE = { left: 140, right: 940, top: 430, bottom: 1150 };

const RED = "#EF4444";
const AMBER = "#F97316";
const YELLOW = "#FACC15";
const CYAN = "#38BDF8";

type CalloutDef = {
  label: string;
  from: number;
  to: number;
  anchor: (s: AnimState) => THREE.Vector3;
  side: "left" | "right";
  dy: number; // badge vertical offset from anchor (px)
  color: string;
};

const at = (id: CueId, o = 0) => cue(id) + o;
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const thigh = (x: number, y: number, z: number) => T.clone().add(v(x, y, z));

/** Inner edge of the left cut face at the swelling: where the hook shows the wall squeezing inward. */
const cutEdge = (s: AnimState) => {
  const phi = WEDGE.from;
  const r = lumenRadius(TRACHEA.ySwell, phi, s.swell, s.t);
  return v(r * Math.sin(phi), TRACHEA.ySwell, r * Math.cos(phi));
};

const CALLOUTS: CalloutDef[] = [
  // already popping on frame 0: the hook names the danger immediately
  { label: "AIRWAY CLOSING", from: -0.08, to: at("close", -0.12), anchor: cutEdge, side: "left", dy: -230, color: RED },
  { label: "HISTAMINE FLOOD", from: at("histamine", -0.1), to: T_OUT - 0.02, anchor: () => v(-0.12, TRACHEA.ySwell + 0.3, -0.2), side: "right", dy: -250, color: AMBER },
  { label: "VESSELS LEAKING", from: at("blood", 0.3), to: T_IN - 0.02, anchor: (s) => v(VESSEL.x + 0.12 * s.vessel, 1.25, VESSEL.z + 0.1), side: "right", dy: -220, color: RED },
  { label: "SWELLING SHUT", from: T_IN + 0.35, to: T_CUT - 0.02, anchor: () => v(0, TRACHEA.ySwell, 0), side: "left", dy: -250, color: RED },
  { label: "OUTER THIGH", from: at("epipen", 0.35), to: T_TRIGGER + 0.2, anchor: () => thigh(FACE_X - 0.25, THIGH.rSkin * Math.cos(0.3), THIGH.rSkin * Math.sin(0.3)), side: "right", dy: 230, color: YELLOW },
  { label: "EPINEPHRINE INJECTED", from: at("injects", 0.05), to: at("muscle", -0.12), anchor: () => thigh(FACE_X + 0.02, BOLUS_C.y, BOLUS_C.z), side: "left", dy: 260, color: CYAN },
  { label: "RAPID ABSORPTION", from: at("absorption", -0.35), to: SECTIONS.stage2.end + 0.3, anchor: (s) => epiPoint(Math.max(0.005, s.epi)), side: "right", dy: 230, color: CYAN },
  { label: "VESSELS CONSTRICT", from: at("squeezes", 0.1), to: at("relaxes", -0.55), anchor: (s) => v(VESSEL.x + 0.1 * s.vessel, 1.25, VESSEL.z + 0.1), side: "right", dy: -240, color: CYAN },
  { label: "MUSCLES RELAX", from: at("relaxes", 0.3), to: at("stopping", -0.15), anchor: () => v(-0.05, TRACHEA.ySwell, -0.3), side: "left", dy: -240, color: CYAN },
  { label: "AIRWAY OPEN", from: at("stopping", 0.05), to: at("closing", 0.55), anchor: () => v(0, 0.55, 0), side: "right", dy: -240, color: CYAN },
];

const BADGE_H = 74;
const badgeWidth = (label: string) => Math.round(label.length * 25.5 + 64);

const Callout: React.FC<{ def: CalloutDef; frame: number }> = ({ def, frame }) => {
  const t = frame / FPS;
  if (t < def.from || t > def.to) return null;
  const s = getState(frame);
  const a = projectToScreen(frame, def.anchor(s));
  if (a.behind) return null;

  const w = badgeWidth(def.label);
  const gapX = 70;
  let bx = def.side === "left" ? a.x - gapX - w : a.x + gapX;
  bx = Math.min(SAFE.right - w, Math.max(SAFE.left, bx));
  let by = a.y + def.dy - BADGE_H / 2;
  by = Math.min(SAFE.bottom - BADGE_H, Math.max(SAFE.top, by));

  // leader: anchor → elbow → badge edge
  const edgeX = bx + w / 2 < a.x ? bx + w : bx;
  const edgeY = by + BADGE_H / 2;
  const elbowX = edgeX + (a.x - edgeX) * 0.35;
  const pts = [
    [a.x, a.y],
    [elbowX, edgeY],
    [edgeX, edgeY],
  ];
  const len = Math.hypot(elbowX - a.x, edgeY - a.y) + Math.abs(edgeX - elbowX);

  const draw = popAt(frame, def.from);
  const badge = popAt(frame, def.from + 0.08);
  const out = ramp(t, def.to - 0.2, def.to);
  const opacity = 1 - out;
  const pulse = (frame - def.from * FPS) / 40;
  const ringR = 9 + 16 * (pulse % 1);

  return (
    <>
      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0, opacity }}>
        <polyline
          points={pts.map((p) => p.join(",")).join(" ")}
          fill="none"
          stroke="#000"
          strokeOpacity={0.45}
          strokeWidth={11}
          strokeLinejoin="round"
          strokeLinecap="round"
          strokeDasharray={len}
          strokeDashoffset={len * (1 - Math.min(1, draw))}
        />
        <polyline
          points={pts.map((p) => p.join(",")).join(" ")}
          fill="none"
          stroke={def.color}
          strokeWidth={5}
          strokeLinejoin="round"
          strokeLinecap="round"
          strokeDasharray={len}
          strokeDashoffset={len * (1 - Math.min(1, draw))}
          style={{ filter: `drop-shadow(0 0 6px ${def.color})` }}
        />
        <circle cx={a.x} cy={a.y} r={ringR} fill="none" stroke={def.color} strokeWidth={3} opacity={1 - (pulse % 1)} />
        <circle cx={a.x} cy={a.y} r={9 * Math.min(1, draw * 1.5)} fill="#FFFFFF" stroke={def.color} strokeWidth={4} />
      </svg>
      <div
        style={{
          position: "absolute",
          left: bx,
          top: by,
          width: w,
          height: BADGE_H,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 12,
          background: "rgba(8, 12, 22, 0.86)",
          border: `4px solid ${def.color}`,
          borderRadius: 14,
          boxShadow: `0 0 24px ${def.color}66, 0 10px 24px rgba(0,0,0,0.5)`,
          fontFamily: FONT_FAMILY,
          fontWeight: 900,
          fontSize: 38,
          letterSpacing: 1,
          color: "#FFFFFF",
          whiteSpace: "nowrap",
          opacity,
          scale: interpolate(badge, [0, 1], [0.6, 1]),
          transformOrigin: def.side === "left" ? "right center" : "left center",
        }}
      >
        <span style={{ width: 12, height: 12, borderRadius: 6, background: def.color, boxShadow: `0 0 12px ${def.color}` }} />
        {def.label}
      </div>
    </>
  );
};

export const Callouts: React.FC = () => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      {CALLOUTS.map((d) => (
        <Callout key={d.label} def={d} frame={frame} />
      ))}
    </AbsoluteFill>
  );
};
