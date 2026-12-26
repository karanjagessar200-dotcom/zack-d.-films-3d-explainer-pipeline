import React from "react";
import { AbsoluteFill, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { Audio } from "@remotion/media";
import { ThreeCanvas } from "@remotion/three";
import { Scene } from "./three/Scene";
import { Captions } from "./hud/Captions";
import { Callouts } from "./hud/Callouts";
import { Meters } from "./hud/Meters";
import { Subscribe, SUBSCRIBE_AT } from "./hud/Subscribe";
import { Disclaimer, DISCLAIMER_AT } from "./hud/Disclaimer";
import { clamp01, cue, CueId, FPS, SECTIONS } from "./timeline";
import { getState, T_CUT, T_IN, T_OUT, T_TRIGGER } from "./state";
import "./fonts";

const f = (seconds: number) => Math.max(0, Math.round(seconds * FPS));
const at = (id: CueId, o = 0) => cue(id) + o;

/** Tactile sound design – every hit is pinned to a spoken word. */
const SoundDesign: React.FC = () => {
  // the whoosh peaks 0.37 s in: land that peak on each cut, or on the fastest part of each camera move
  const whooshAt = [
    at("close", -0.3),
    T_OUT - 0.36,
    T_IN - 0.36,
    T_CUT - 0.36,
    SECTIONS.stage2.end - 0.2,
    at("relaxes", -0.6),
    at("stopping", -0.2),
    at("closing", -0.45),
  ];
  return (
    <>
      <Audio src={staticFile("voiceover.mp3")} volume={1} />
      <Audio src={staticFile("sfx/tension_bed.wav")} volume={0.08} />
      {whooshAt.map((s, i) => (
        <Audio key={i} from={f(s)} src={staticFile("sfx/whoosh.wav")} volume={0.26} />
      ))}
      <Audio from={f(at("floods", -0.3))} src={staticFile("sfx/heartbeat.wav")} volume={0.3} />
      <Audio from={f(at("shut", -1.45))} src={staticFile("sfx/riser.wav")} volume={0.22} />
      <Audio from={f(at("shut", 0.2))} src={staticFile("sfx/thump.wav")} volume={0.24} />
      <Audio from={f(at("jamming", 0.1))} src={staticFile("sfx/thump.wav")} volume={0.2} />
      {/* climax: spring-loaded click + sub-bass thump as the needle fires */}
      <Audio from={f(T_TRIGGER - 0.02)} src={staticFile("sfx/inject.wav")} volume={0.35} />
      <Audio from={f(T_TRIGGER - 0.02)} src={staticFile("sfx/thump.wav")} volume={0.32} />
      <Audio from={f(at("injects", 0.05))} src={staticFile("sfx/hiss.wav")} volume={0.22} />
      <Audio from={f(at("within", -1.55))} src={staticFile("sfx/riser.wav")} volume={0.22} />
      <Audio from={f(at("within", -0.03))} src={staticFile("sfx/thump.wav")} volume={0.18} />
      <Audio from={f(at("relaxes", -0.1))} src={staticFile("sfx/rush.wav")} volume={0.3} />
      <Audio from={f(SUBSCRIBE_AT)} src={staticFile("sfx/tick.wav")} volume={0.3} />
      <Audio from={f(DISCLAIMER_AT)} src={staticFile("sfx/tick.wav")} volume={0.22} />
    </>
  );
};

export const MainShort: React.FC = () => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const s = getState(frame);

  // red alarm pulses with the heartbeat while the airway is nearly shut; flashes on impacts
  const alarm = clamp01((40 - s.airwayPct) / 30) * (0.55 + 0.45 * s.beat);
  const relief = 4 * s.rush * (1 - s.rush);

  return (
    <AbsoluteFill style={{ background: "linear-gradient(180deg, #090D16 0%, #0E1421 55%, #141C2B 100%)" }}>
      {/* soft studio glow behind the subject */}
      <AbsoluteFill
        style={{
          background: "radial-gradient(ellipse 70% 42% at 50% 44%, rgba(56,189,248,0.13) 0%, rgba(56,189,248,0.04) 45%, rgba(0,0,0,0) 75%)",
        }}
      />
      <ThreeCanvas width={width} height={height} gl={{ antialias: true, alpha: true, preserveDrawingBuffer: true }} camera={{ fov: 38, position: [0, 1, 8] }}>
        <Scene />
      </ThreeCanvas>

      {/* vignette */}
      <AbsoluteFill style={{ background: "radial-gradient(ellipse 85% 70% at 50% 45%, rgba(0,0,0,0) 55%, rgba(3,5,10,0.75) 100%)" }} />
      <AbsoluteFill
        style={{
          background: "radial-gradient(ellipse 80% 65% at 50% 45%, rgba(0,0,0,0) 50%, rgba(239,68,68,0.55) 100%)",
          opacity: alarm * 0.5,
        }}
      />
      <AbsoluteFill style={{ background: "#EF4444", opacity: s.flashRed * 0.14, mixBlendMode: "screen" }} />
      <AbsoluteFill style={{ background: "#BAE6FD", opacity: s.flashCyan * 0.22, mixBlendMode: "screen" }} />
      {/* white flash that sells the hard cut from the throat to the thigh */}
      <AbsoluteFill style={{ background: "#F8FAFC", opacity: s.flashCut * 0.4, mixBlendMode: "screen" }} />
      <AbsoluteFill
        style={{
          background: "radial-gradient(ellipse 70% 55% at 50% 45%, rgba(56,189,248,0.35) 0%, rgba(56,189,248,0) 70%)",
          opacity: relief * 0.5,
          mixBlendMode: "screen",
        }}
      />

      <Meters />
      <Callouts />
      <Captions />
      <Subscribe />
      <Disclaimer />
      <SoundDesign />
    </AbsoluteFill>
  );
};
