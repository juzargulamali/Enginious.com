"use client";

import { useEffect, useRef, useState } from "react";
import type { DemoProps } from "./DemoFrame";

const ROWS = 5;
const FACES = ["A", "B", "C"] as const;
type Preset = "wall" | "second" | "third" | "twist";
const PRESETS: { key: Preset; label: string; note: string }[] = [
  { key: "wall", label: "One picture", note: "Every section shows its first face: the sections join into one continuous picture." },
  { key: "second", label: "Second picture", note: "All sections turn together and a second picture takes over the whole surface." },
  { key: "third", label: "Third picture", note: "The third face of every section: a third picture on the same structure." },
  { key: "twist", label: "Twist", note: "Each section is turned a little further than the one below it, so the stack reads as a spiral." },
];
const presetAngles = (p: Preset): number[] => Array.from({ length: ROWS }, (_, i) => (p === "wall" ? 0 : p === "second" ? -120 : p === "third" ? -240 : (i - 2) * 22));
const faceOf = (deg: number) => FACES[((Math.round(-deg / 120) % 3) + 3) % 3];
/** How far a face is turned away from the viewer, 0 (facing) to 1 (edge-on or behind): drives the shading that gives the prism its depth. */
const shade = (rowAngle: number, face: number) => { const a = (((rowAngle + face * 120) % 360) + 540) % 360 - 180; return Math.min(1, Math.abs(a) / 90); };

/**
 * Tri-Helix, conceptually: a stack of three-sided sections, each turning on the vertical axis. Drag a section (or focus it and use the arrow
 * keys) to turn it; released, it settles on the nearest face. Configurations turn the sections one after another, from the bottom up.
 * The company profile describes rotating triangular screens that stack, turn 360 degrees and join into an LED wall; nothing here states
 * a size, a speed or a count. The three pictures are abstract graphics (or the CMS demonstration images when given).
 */
export default function TriHelix({ images, reduced, active, touched }: DemoProps) {
  const [angles, setAngles] = useState<number[]>(() => presetAngles("twist"));
  const [preset, setPreset] = useState<Preset | null>("twist");
  const [dragging, setDragging] = useState<number | null>(null);
  const [cascade, setCascade] = useState(false); // sections follow one another (configurations), or answer at once (direct handling)
  const drag = useRef<{ row: number; x: number; start: number; moved: boolean } | null>(null);
  const used = useRef(false);
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);
  useEffect(() => { if (touched) used.current = true; }, [touched]);
  // Once, when the demonstration first comes on screen: the middle section swings out and back, to show that the sections turn.
  const introduced = useRef(false);
  useEffect(() => {
    if (!active || reduced || introduced.current) return;
    introduced.current = true;
    const nudge = (by: number, at: number) => timers.current.push(window.setTimeout(() => { if (!used.current) setAngles((a) => a.map((v, i) => (i === 2 ? v + by : v))); }, at));
    nudge(-46, 900); nudge(46, 1750);
  }, [active, reduced]);

  const turn = (row: number, by: number) => { used.current = true; setCascade(false); setPreset(null); setAngles((a) => a.map((v, i) => (i === row ? Math.round((v + by) / 120) * 120 : v))); };
  const apply = (p: Preset) => { used.current = true; setCascade(true); setPreset(p); setAngles((a) => { const t = presetAngles(p); return a.map((v, i) => t[i] + Math.round((v - t[i]) / 360) * 360); }); };
  const fullTurn = () => { used.current = true; setCascade(true); setPreset(null); setAngles((a) => a.map((v) => Math.round(v / 120) * 120 - 360)); };

  const down = (row: number) => (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    used.current = true; setCascade(false);
    drag.current = { row, x: e.clientX, start: angles[row], moved: false };
    e.currentTarget.setPointerCapture(e.pointerId); setDragging(row);
  };
  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current; if (!d) return;
    const dx = e.clientX - d.x; if (Math.abs(dx) > 4) d.moved = true;
    const w = e.currentTarget.getBoundingClientRect().width || 1;
    setAngles((a) => a.map((v, i) => (i === d.row ? d.start + (dx / w) * 240 : v)));
  };
  const up = () => {
    const d = drag.current; if (!d) return;
    drag.current = null; setDragging(null);
    if (d.moved) { setPreset(null); setAngles((a) => a.map((v, i) => (i === d.row ? Math.round(v / 120) * 120 : v))); }
  };

  const settled = angles.every((a) => Math.abs(a - Math.round(a / 120) * 120) < 1);
  const allSame = settled && angles.every((a) => faceOf(a) === faceOf(angles[0]));
  const note = preset ? PRESETS.find((p) => p.key === preset)!.note : allSame ? "The sections are aligned: one continuous picture." : "Sections are showing different faces: each one is turned on its own.";

  return (
    <div className="dth" data-reduced={reduced || undefined} data-cascade={cascade || undefined}>
      <div className="dth-scene" data-demo-surface>
        <div className="dth-stack">
          {Array.from({ length: ROWS }, (_, vis) => {
            const row = ROWS - 1 - vis; // row 0 is the bottom section
            return (
              <div
                key={row}
                className="dth-row"
                role="slider"
                tabIndex={0}
                aria-label={`Section ${row + 1} of ${ROWS}`}
                aria-valuemin={1} aria-valuemax={3} aria-valuenow={FACES.indexOf(faceOf(angles[row])) + 1} aria-valuetext={`Picture ${FACES.indexOf(faceOf(angles[row])) + 1}`}
                data-row={row} data-face={faceOf(angles[row])} data-drag={dragging === row || undefined}
                style={{ ["--i" as string]: row }}
                onPointerDown={down(row)} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
                onKeyDown={(e) => { if (e.key === "ArrowLeft") { e.preventDefault(); turn(row, 120); } else if (e.key === "ArrowRight") { e.preventDefault(); turn(row, -120); } }}
              >
                <div className="dth-prism" style={{ transform: `rotateY(${angles[row].toFixed(1)}deg)` }}>
                  {FACES.map((f, i) => (
                    <div key={f} className="dth-face" data-f={f} style={{ transform: `rotateY(${i * 120}deg) translateZ(var(--apo))`, backgroundPosition: `50% ${(vis / (ROWS - 1)) * 100}%`, ["--sh" as string]: shade(angles[row], i).toFixed(2), ...(images[i] ? { backgroundImage: `url("${images[i]}")` } : null) }} />
                  ))}
                  <div className="dth-cap" aria-hidden="true" />
                </div>
              </div>
            );
          })}
        </div>
        <div className="dth-base" aria-hidden="true" />
      </div>
      <div className="demo-controls" role="group" aria-label="Tri-Helix configurations">
        {PRESETS.map((p) => <button key={p.key} type="button" className="chip" data-demo-preset={p.key} aria-pressed={preset === p.key} onClick={() => apply(p.key)}>{p.label}</button>)}
        <button type="button" className="chip" data-demo-preset="turn" onClick={fullTurn}>Full turn ↻</button>
      </div>
      <p className="demo-status" role="status" data-demo-status>{note}</p>
    </div>
  );
}
