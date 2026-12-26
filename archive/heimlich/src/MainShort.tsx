import React from "react";
import { AbsoluteFill, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { Audio } from "@remotion/media";
import { ThreeCanvas } from "@remotion/three";
import { Scene } from "./three/Scene";
import { Captions } from "./hud/Captions";
import { Callouts } from "./hud/Callouts";
import { Meters } from "./hud/Meters";
import { cue, CueId, FPS, SECTIONS } from "./timeline";
import { getState } from "./state";
import "./fonts";

const f = (seconds: number) => Math.max(0, Math.round(seconds * FPS));

/** Tactile sound design – every hit is pinned to a spoken word. */
const SoundDesign: React.FC = () => {
  const whooshAt: number[] = [SECTIONS.stage1.start - 0.35, SECTIONS.stage2.start - 0.3, cue("ribs") - 0.25, SECTIONS.stage3.start - 0.3, SECTIONS.twist.start - 0.2];
  const hit = (id: CueId, o = 0) => f(cue(id) + o);
  return (
    <>
      <Audio src={staticFile("voiceover.mp3")} volume={1} />
      <Audio src={staticFile("sfx/tension_bed.wav")} volume={0.08} />
      {whooshAt.map((s, i) => (
        <Audio key={i} from={f(s)} src={staticFile("sfx/whoosh.wav")} volume={0.26} />
      ))}
      <Audio from={hit("jam", -0.05)} src={staticFile("sfx/thump.wav")} volume={0.22} />
      <Audio from={hit("heart", -0.1)} src={staticFile("sfx/heartbeat.wav")} volume={0.3} />
      <Audio from={hit("slams", -0.03)} src={staticFile("sfx/thump.wav")} volume={0.35} />
      <Audio from={f(cue("blasts") - 1.5)} src={staticFile("sfx/riser.wav")} volume={0.24} />
      {/* climax: sub-bass thump + cork pop as the food fires out */}
      <Audio from={hit("launching", -0.04)} src={staticFile("sfx/pop.wav")} volume={0.35} />
    </>
  );
};

export const MainShort: React.FC = () => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const s = getState(frame);

  // red alarm vignette while starved of oxygen; quick flashes on impacts
  const alarm = Math.max(0, (98 - s.o2) / 37) * (0.55 + 0.45 * Math.sin(frame * 0.2));
  const slamFlash = s.slamRing >= 0 ? (1 - s.slamRing) ** 3 : 0;
  const launchFlash = s.launchRing >= 0 ? (1 - s.launchRing) ** 3 : 0;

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
          opacity: alarm * 0.55,
        }}
      />
      <AbsoluteFill style={{ background: "#EF4444", opacity: slamFlash * 0.16, mixBlendMode: "screen" }} />
      <AbsoluteFill style={{ background: "#FED7AA", opacity: launchFlash * 0.2, mixBlendMode: "screen" }} />

      <Meters />
      <Callouts />
      <Captions />
      <SoundDesign />
    </AbsoluteFill>
  );
};
