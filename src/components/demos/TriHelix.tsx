"use client";

import { useEffect, useRef, useState } from "react";
import type { DemoProps } from "./DemoFrame";

const ROWS = 5;
const FACES = ["A", "B", "C"] as const;
type Preset = "wall" | "second" | "twist";
const PRESETS: { key: Preset; label: string; note: string }[] = [
  { key: "wall", label: "LED wall", note: "Every section shows the same face: the sections join into one picture." },
  { key: "second", label: "Second face", note: "All sections turn together to a second picture." },
  { key: "twist", label: "Twist", note: "Each section is turned a little further than the one below it." },
];
const presetAngles = (p: Preset): number[] => Array.from({ length: ROWS }, (_, i) => (p === "wall" ? 0 : p === "second" ? -120 : (i - 2) * 30));
const faceOf = (deg: number) => FACES[((Math.round(-deg / 120) % 3) + 3) % 3];

/**
 * Tri-Helix, conceptually: a stack of three-sided sections, each turning on the vertical axis. Drag a section (or focus it and use the arrow
 * keys) to turn it; released, it settles on the nearest face. The company profile describes rotating triangular screens that stack, turn
 * 360 degrees and join into an LED wall; nothing here states a size, a speed or a count.
 */
export default function TriHelix({ images, reduced }: DemoProps) {
  const [angles, setAngles] = useState<number[]>(() => presetAngles("twist"));
  const [preset, setPreset] = useState<Preset | null>("twist");
  const [dragging, setDragging] = useState<number | null>(null);
  const drag = useRef<{ row: number; x: number; start: number; moved: boolean } | null>(null);
  const spin = useRef(0);
  useEffect(() => () => window.clearTimeout(spin.current), []);

  const turn = (row: number, by: number) => { setPreset(null); setAngles((a) => a.map((v, i) => (i === row ? Math.round((v + by) / 120) * 120 : v))); };
  const apply = (p: Preset) => { setPreset(p); setAngles(presetAngles(p)); };
  const fullTurn = () => { setPreset(null); setAngles((a) => a.map((v) => Math.round(v / 120) * 120 - 360)); };

  const down = (row: number) => (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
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

  const allSame = angles.every((a) => faceOf(a) === faceOf(angles[0]) && Math.abs(a - Math.round(a / 120) * 120) < 1);
  const note = preset ? PRESETS.find((p) => p.key === preset)!.note : allSame ? "The sections are aligned: one continuous picture." : "Sections are showing different faces.";

  return (
    <div className="dth" data-reduced={reduced || undefined}>
      <div className="dth-stack" data-demo-surface>
        {Array.from({ length: ROWS }, (_, vis) => {
          const row = ROWS - 1 - vis; // row 0 is the bottom section
          return (
            <div
              key={row}
              className="dth-row"
              role="slider"
              tabIndex={0}
              aria-label={`Section ${row + 1} of ${ROWS}`}
              aria-valuemin={1} aria-valuemax={3} aria-valuenow={FACES.indexOf(faceOf(angles[row])) + 1} aria-valuetext={`Face ${faceOf(angles[row])}`}
              data-row={row} data-face={faceOf(angles[row])} data-drag={dragging === row || undefined}
              onPointerDown={down(row)} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
              onKeyDown={(e) => { if (e.key === "ArrowLeft") { e.preventDefault(); turn(row, 120); } else if (e.key === "ArrowRight") { e.preventDefault(); turn(row, -120); } }}
            >
              <div className="dth-prism" style={{ transform: `rotateY(${angles[row].toFixed(1)}deg)` }}>
                {FACES.map((f, i) => (
                  <div key={f} className="dth-face" data-f={f} style={{ transform: `rotateY(${i * 120}deg) translateZ(var(--apo))`, backgroundPosition: `50% ${(vis / (ROWS - 1)) * 100}%`, ...(images[i] ? { backgroundImage: `url("${images[i]}")` } : null) }} />
                ))}
              </div>
            </div>
          );
        })}
        <div className="dth-floor" aria-hidden="true" />
      </div>
      <div className="demo-controls" role="group" aria-label="Tri-Helix configurations">
        {PRESETS.map((p) => <button key={p.key} type="button" className="chip" data-demo-preset={p.key} aria-pressed={preset === p.key} onClick={() => apply(p.key)}>{p.label}</button>)}
        <button type="button" className="chip" data-demo-preset="turn" onClick={fullTurn}>Full turn ↻</button>
      </div>
      <p className="demo-status" role="status" data-demo-status>{note}</p>
    </div>
  );
}
