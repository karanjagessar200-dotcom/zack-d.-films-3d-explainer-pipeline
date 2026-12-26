import React from "react";
import { CalculateMetadataFunction, Composition } from "remotion";
import { MainShort } from "./MainShort";
import timestamps from "./data/timestamps.json";
import { FPS, HEIGHT, TAIL_SECONDS, WIDTH } from "./timeline";

/** Audio-driven length: voiceover duration + 0.4 s tail, never cut mid-syllable. */
const calculateMetadata: CalculateMetadataFunction<Record<string, unknown>> = () => ({
  durationInFrames: Math.ceil((timestamps.duration + TAIL_SECONDS) * FPS),
});

export const RemotionRoot: React.FC = () => (
  <Composition
    id="MainShort"
    component={MainShort}
    durationInFrames={Math.ceil((timestamps.duration + TAIL_SECONDS) * FPS)}
    fps={FPS}
    width={WIDTH}
    height={HEIGHT}
    defaultProps={{}}
    calculateMetadata={calculateMetadata}
  />
);
