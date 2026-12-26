import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame } from "remotion";
import { FPS, POP_SPRING, WORDS, Word } from "../timeline";
import { FONT_FAMILY } from "../fonts";

const RED = "#EF4444";
const CYAN = "#38BDF8";
const YELLOW = "#FACC15";

/** Danger words flash red, the drug/relief words cyan, everything else yellow. */
const DANGER = new Set(["severe", "allergic", "immune", "close", "minutes", "floods", "histamine", "leak", "swell", "shut", "closing"]);
const RELIEF = new Set(["epipen", "injects", "pure", "epinephrine", "rapid", "absorption", "within", "seconds", "squeezes", "relaxes", "muscles", "stopping"]);

const accentFor = (w: Word) => {
  const k = w.word.toLowerCase();
  if (k === "airway") {
    // "relaxes airway muscles" is the relief beat; every other "airway" is the threat
    const prev = WORDS[WORDS.indexOf(w) - 1];
    return prev?.word.toLowerCase() === "relaxes" ? CYAN : RED;
  }
  if (DANGER.has(k)) return RED;
  if (RELIEF.has(k)) return CYAN;
  return YELLOW;
};

type Chunk = { words: Word[]; start: number; end: number };

/** Words a chunk should never end on (they belong to the next phrase). */
const WEAK = new Set(["a", "the", "of", "your", "that", "and", "up", "to", "in", "or", "like", "over", "from", "under", "but"]);

/** 2–4 words per chunk, broken at punctuation, never ending on an article/preposition. */
const buildChunks = (words: Word[]): Chunk[] => {
  const groups: Word[][] = [];
  let cur: Word[] = [];
  words.forEach((w, i) => {
    cur.push(w);
    const next = words[i + 1];
    const chars = cur.reduce((n, x) => n + x.word.length + 1, 0);
    if (!next || w.pause || cur.length >= 3 || (cur.length >= 2 && chars + next.word.length > 17)) {
      groups.push(cur);
      cur = [];
    }
  });
  // don't strand a weak word at the end of a chunk
  for (let i = 0; i < groups.length - 1; i++) {
    const g = groups[i];
    const last = g[g.length - 1];
    if (g.length > 1 && !last.pause && WEAK.has(last.word.toLowerCase()) && groups[i + 1].length < 4) {
      groups[i + 1].unshift(g.pop()!);
      i--;
    }
  }
  // merge single-word chunks into the same clause
  for (let i = 0; i < groups.length; i++) {
    if (groups[i].length !== 1) continue;
    const prev = groups[i - 1];
    const next = groups[i + 1];
    if (prev && prev.length <= 3 && !prev[prev.length - 1].pause) {
      prev.push(...groups[i]);
      groups.splice(i--, 1);
    } else if (next && next.length <= 3 && !groups[i][0].pause) {
      next.unshift(...groups[i]);
      groups.splice(i--, 1);
    }
  }
  return groups.map((g) => ({ words: g, start: g[0].start, end: g[g.length - 1].end }));
};

const CHUNKS = buildChunks(WORDS);

export const Captions: React.FC = () => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const idx = CHUNKS.findIndex((c, i) => {
    const next = CHUNKS[i + 1];
    const until = next ? next.start - 0.04 : c.end + 0.25; // clear the band for the subscribe badge
    return t >= c.start - 0.06 && t < until;
  });
  if (idx === -1) return null;
  const chunk = CHUNKS[idx];
  const chunkFrame = Math.round((chunk.start - 0.06) * FPS);
  const enter = spring({ frame: frame - chunkFrame, fps: FPS, config: POP_SPRING });

  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <div
        style={{
          position: "absolute",
          // inner margin: an edge word popped to 1.15× must still stay inside the 140–940 safe zone
          left: 164,
          width: 752,
          top: 1185,
          height: 230,
          display: "flex",
          flexWrap: "wrap",
          alignContent: "center",
          justifyContent: "center",
          columnGap: 40,
          rowGap: 0,
          fontFamily: FONT_FAMILY,
          fontWeight: 900,
          fontSize: 80,
          lineHeight: 1.08,
          textTransform: "uppercase",
          letterSpacing: -1,
          scale: interpolate(enter, [0, 1], [0.86, 1]),
          opacity: interpolate(enter, [0, 0.35], [0, 1], { extrapolateRight: "clamp" }),
          translate: `0px ${interpolate(enter, [0, 1], [26, 0])}px`,
        }}
      >
        {chunk.words.map((w, i) => {
          const wf = Math.round(w.start * FPS);
          const nextStart = chunk.words[i + 1]?.start ?? Infinity;
          const active = t >= w.start - 0.02 && t < nextStart - 0.02;
          const pop = spring({ frame: frame - wf, fps: FPS, config: POP_SPRING });
          const settle = active ? interpolate(pop, [0, 1], [1, 1.15]) : 1;
          return (
            <span
              key={`${idx}-${i}`}
              style={{
                display: "inline-block",
                color: active ? accentFor(w) : "#FFFFFF",
                WebkitTextStroke: "6px #000000",
                paintOrder: "stroke fill",
                textShadow: "0 8px 0 rgba(0,0,0,0.55), 0 0 28px rgba(0,0,0,0.55)",
                scale: settle,
                opacity: t >= w.start - 0.02 ? 1 : 0.92,
              }}
            >
              {w.word}
            </span>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};
