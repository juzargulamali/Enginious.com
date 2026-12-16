"use client";

import { useMemo, useState } from "react";
import type { DemoProps } from "./DemoFrame";

const COLS = 12, WALL_ROWS = 5, CEIL_ROWS = 3, ALL_ROWS = WALL_ROWS + CEIL_ROWS;
type Pattern = "wave" | "ripple" | "sweep" | "touch" | "still";
const PATTERNS: { key: Exclude<Pattern, "touch">; label: string; note: string }[] = [
  { key: "wave", label: "Wave", note: "Wave: a crest travels across the surface from one side to the other." },
  { key: "ripple", label: "Ripple", note: "Ripple: movement spreads outwards from the centre in rings." },
  { key: "sweep", label: "Sweep", note: "Sweep: a diagonal line climbs the wall and carries on across the ceiling." },
  { key: "still", label: "Rest", note: "Rest: the surface lies flat, like a plain wall and ceiling." },
];
type Part = "both" | "wall" | "ceiling";
const PART_LABEL: Record<Part, string> = { both: "Wall and ceiling", wall: "Wall", ceiling: "Ceiling" };

/** Where in its cycle the tile at column c, row r starts (0 to 1). Rows count up the wall (0 at the floor) and on across the ceiling. */
const PHASE = {
  wave: (c: number) => c / COLS,
  ripple: (c: number, r: number) => (Math.hypot(c - (COLS - 1) / 2, (r - (ALL_ROWS - 1) / 2) * 1.4) / 7.5) % 1,
  sweep: (c: number, r: number) => (c + r * 1.5) / (COLS + ALL_ROWS * 1.5),
};

/**
 * Kinetic Wall & Ceiling, conceptually: a wall and a ceiling of tiles that move in step. Tap the surface to send a ripple from that point;
 * choose a pattern; look at the wall, the ceiling or both. The company profile describes synchronised kinetic surfaces carrying wave-like
 * content through a space; the tile count, travel and timing here are illustrative. With reduced motion the patterns are still poses.
 * Every tile carries the starting point of each pattern as its own value, so choosing a pattern changes one attribute, not 96 elements.
 */
export default function KineticWall({ reduced, active }: DemoProps) {
  const [pattern, setPattern] = useState<Pattern>("wave");
  const [part, setPart] = useState<Part>("both");
  const [tap, setTap] = useState<{ c: number; r: number; n: number } | null>(null);
  const note = pattern === "touch" ? "A ripple spreads from the point you touched. Tap again anywhere, or choose a pattern." : PATTERNS.find((p) => p.key === pattern)!.note;

  const grid = useMemo(() => {
    const cell = (rows: number, ceiling: boolean) => Array.from({ length: rows * COLS }, (_, i) => {
      const c = i % COLS, r = Math.floor(i / COLS);
      // drawn top to bottom; the logical row counts up the wall (floor = 0) and continues over the ceiling (front edge last)
      const logical = ceiling ? WALL_ROWS + (CEIL_ROWS - 1 - r) : WALL_ROWS - 1 - r;
      return { c, logical, style: { ["--pw" as string]: PHASE.wave(c).toFixed(3), ["--pr" as string]: PHASE.ripple(c, logical).toFixed(3), ["--ps" as string]: PHASE.sweep(c, logical).toFixed(3) } };
    });
    return { wall: cell(WALL_ROWS, false), ceiling: cell(CEIL_ROWS, true) };
  }, []);

  const send = (c: number, r: number) => { setTap((t) => ({ c, r, n: (t?.n ?? 0) + 1 })); setPattern("touch"); };
  const tiles = (list: typeof grid.wall) => list.map((t, i) => (
    <span key={i} className="dkw-tile" data-c={t.c} data-r={t.logical}
      style={pattern === "touch" && tap ? { ...t.style, ["--pt" as string]: (Math.hypot(t.c - tap.c, (t.logical - tap.r) * 1.2) * 0.07).toFixed(3) } : t.style} />
  ));
  const onTap = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>(".dkw-tile");
    if (el) send(Number(el.dataset.c), Number(el.dataset.r));
  };
  const onKey = (e: React.KeyboardEvent<HTMLDivElement>) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); send((COLS - 1) / 2, (ALL_ROWS - 1) / 2); } };
  const running = active && !reduced && pattern !== "still";

  return (
    <div className="dkw" data-pattern={pattern} data-part={part} data-run={running ? "1" : "0"} data-reduced={reduced || undefined}>
      <div className="dkw-room" data-demo-surface role="button" tabIndex={0} aria-label="Kinetic surface. Press Enter to send a ripple from the centre." onClick={onTap} onKeyDown={onKey}>
        <div className="dkw-rig" key={pattern === "touch" ? `t${tap?.n}` : "p"}>
          <div className="dkw-ceiling" data-off={part === "wall" || undefined} aria-hidden="true">{tiles(grid.ceiling)}</div>
          <div className="dkw-wall" data-off={part === "ceiling" || undefined} aria-hidden="true">{tiles(grid.wall)}</div>
          <div className="dkw-floor" aria-hidden="true" />
        </div>
      </div>
      <div className="demo-controls" role="group" aria-label="Movement pattern">
        {PATTERNS.map((p) => <button key={p.key} type="button" className="chip" data-demo-pattern={p.key} aria-pressed={pattern === p.key} onClick={() => setPattern(p.key)}>{p.label}</button>)}
        <span className="demo-sep" aria-hidden="true" />
        {(["both", "wall", "ceiling"] as Part[]).map((k) => <button key={k} type="button" className="chip" data-demo-part={k} aria-pressed={part === k} onClick={() => setPart(k)}>{PART_LABEL[k]}</button>)}
      </div>
      <p className="demo-status" role="status" data-demo-status>{note}{reduced && pattern !== "still" ? " Shown as a still pose because reduced motion is on." : ""}</p>
    </div>
  );
}
