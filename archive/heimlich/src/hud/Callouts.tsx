import React from "react";
import * as THREE from "three";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { cue, CueId, FPS, popAt, ramp, SECTIONS } from "../timeline";
import { AnimState, getState } from "../state";
import { projectToScreen } from "../three/camera";
import { foodPosition, LUNG, P } from "../three/paths";
import { FONT_FAMILY } from "../fonts";

/** Shorts safe zone (px) – callout badges are clamped inside it, above the caption band. */
const SAFE = { left: 140, right: 940, top: 420, bottom: 1150 };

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

const CALLOUTS: CalloutDef[] = [
  { label: "RESIDUAL AIR", from: at("hookHidden", -0.1), to: SECTIONS.hook.end + 0.15, anchor: () => v(-0.78, 0.35, 0.15), side: "left", dy: -170, color: "#38BDF8" },
  { label: "FOOD STUCK", from: at("jam", 0.05), to: at("blocked", -0.05), anchor: (s) => foodPosition(s), side: "left", dy: -150, color: "#F97316" },
  { label: "AIRWAY SEALED", from: at("blocked"), to: at("oxygen", -0.3), anchor: () => v(0, 2.05, 0.08), side: "left", dy: 120, color: "#EF4444" },
  { label: "HEART RACING", from: at("heart"), to: at("fourMinutes", 0.2), anchor: () => P.heart.clone().add(v(0.15, 0.05, 0.15)), side: "right", dy: -180, color: "#EF4444" },
  { label: "BRAIN STARVING", from: at("brain", -0.1), to: SECTIONS.stage2.start, anchor: () => P.brain.clone().add(v(0.12, 0.1, 0.25)), side: "right", dy: 230, color: "#EF4444" },
  { label: "1+ LITER TRAPPED", from: at("liter", -0.05), to: at("fist", -0.25), anchor: () => LUNG.center(-1).clone().add(v(-0.1, 0.2, 0.2)), side: "right", dy: -230, color: "#38BDF8" },
  { label: "UPWARD THRUST", from: at("fist", 0.3), to: at("slams", -0.05), anchor: (s) => v(s.fist.x, s.fist.y + 0.05, s.fist.z), side: "left", dy: 150, color: "#F97316" },
  { label: "DIAPHRAGM PISTON", from: at("slams"), to: SECTIONS.stage3.start, anchor: (s) => v(-0.45, -0.82 + s.lift, 0.35), side: "left", dy: -260, color: "#EF4444" },
  { label: "PRESSURE SPIKE", from: at("pressure", -0.05), to: at("blasts", -0.1), anchor: () => LUNG.center(1).clone().add(v(0.15, 0.25, 0.15)), side: "right", dy: -250, color: "#EF4444" },
  { label: "AIR BLAST", from: at("blasts"), to: at("launching", -0.1), anchor: () => v(0, 1.75, 0.12), side: "left", dy: -120, color: "#F97316" },
  { label: "AIRWAY CLEAR", from: at("cork", -0.1), to: SECTIONS.twist.start, anchor: () => P.larynx.clone().add(v(0, 0, 0.12)), side: "left", dy: 160, color: "#38BDF8" },
  { label: "FORCED COUGH", from: at("cough", -0.05), to: at("because", 0.25), anchor: () => v(0, 1.9, 0.1), side: "right", dy: -150, color: "#38BDF8" },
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
          stroke={def.color}
          strokeWidth={5}
          strokeLinejoin="round"
          strokeLinecap="round"
          strokeDasharray={len}
          strokeDashoffset={len * (1 - Math.min(1, draw))}
          style={{ filter: `drop-shadow(0 0 6px ${def.color})` }}
        />
        <polyline
          points={pts.map((p) => p.join(",")).join(" ")}
          fill="none"
          stroke="#000"
          strokeOpacity={0.35}
          strokeWidth={11}
          strokeDasharray={len}
          strokeDashoffset={len * (1 - Math.min(1, draw))}
          style={{ mixBlendMode: "multiply" }}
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
