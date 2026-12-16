"use client";

import { useState } from "react";
import type { DemoProps } from "./DemoFrame";

const COLS = 12, WALL_ROWS = 5, CEIL_ROWS = 3;
type Pattern = "wave" | "ripple" | "sweep" | "still";
const PATTERNS: { key: Pattern; label: string; note: string }[] = [
  { key: "wave", label: "Wave", note: "A wave travels across the surface from one side to the other." },
  { key: "ripple", label: "Ripple", note: "Movement spreads outwards from the centre." },
  { key: "sweep", label: "Sweep", note: "A diagonal sweep crosses the wall and continues over the ceiling." },
  { key: "still", label: "Rest", note: "At rest the surface is flat, like a plain wall and ceiling." },
];
type Part = "both" | "wall" | "ceiling";

/** Delay (as a fraction of one cycle) of the tile at column c, row r, where rows count up the wall and on across the ceiling. */
function phase(p: Pattern, c: number, r: number): number {
  if (p === "wave") return c / COLS;
  if (p === "ripple") return Math.hypot(c - (COLS - 1) / 2, (r - (WALL_ROWS + CEIL_ROWS - 1) / 2) * 1.4) / 8;
  if (p === "sweep") return (c + r * 1.5) / (COLS + (WALL_ROWS + CEIL_ROWS) * 1.5);
  return 0;
}

/**
 * Kinetic Wall & Ceiling, conceptually: a wall and a ceiling of tiles that move in step. Choose a pattern; choose the wall, the ceiling or
 * both. The company profile describes synchronised kinetic surfaces carrying wave-like content through a space; the tile count, travel and
 * timing here are illustrative. With reduced motion the patterns are shown as still poses.
 */
export default function KineticWall({ reduced, active }: DemoProps) {
  const [pattern, setPattern] = useState<Pattern>("wave");
  const [part, setPart] = useState<Part>("both");
  const cur = PATTERNS.find((p) => p.key === pattern)!;
  const tiles = (rows: number, offset: number) => Array.from({ length: rows * COLS }, (_, i) => {
    const c = i % COLS, r = Math.floor(i / COLS);
    // rows are drawn top to bottom; the logical row counts up the wall (bottom = 0) and continues over the ceiling (front edge last)
    const logical = offset === 0 ? WALL_ROWS - 1 - r : WALL_ROWS + (CEIL_ROWS - 1 - r);
    return <span key={i} className="dkw-tile" style={{ ["--p" as string]: phase(pattern, c, logical).toFixed(3) }} />;
  });
  return (
    <div className="dkw" data-pattern={pattern} data-part={part} data-run={active && !reduced && pattern !== "still" ? "1" : "0"} data-reduced={reduced || undefined}>
      <div className="dkw-room" data-demo-surface aria-hidden="true">
        <div className="dkw-ceiling" data-off={part === "wall" || undefined}>{tiles(CEIL_ROWS, 1)}</div>
        <div className="dkw-wall" data-off={part === "ceiling" || undefined}>{tiles(WALL_ROWS, 0)}</div>
        <div className="dkw-floor" />
      </div>
      <div className="demo-controls" role="group" aria-label="Movement pattern">
        {PATTERNS.map((p) => <button key={p.key} type="button" className="chip" data-demo-pattern={p.key} aria-pressed={pattern === p.key} onClick={() => setPattern(p.key)}>{p.label}</button>)}
        <span className="demo-sep" aria-hidden="true" />
        {(["both", "wall", "ceiling"] as Part[]).map((k) => <button key={k} type="button" className="chip" data-demo-part={k} aria-pressed={part === k} onClick={() => setPart(k)}>{k === "both" ? "Wall and ceiling" : k === "wall" ? "Wall" : "Ceiling"}</button>)}
      </div>
      <p className="demo-status" role="status" data-demo-status>{cur.note}{reduced && pattern !== "still" ? " Shown as a still pose because reduced motion is on." : ""}</p>
    </div>
  );
}
