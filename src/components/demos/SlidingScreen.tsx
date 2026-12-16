"use client";

import { useRef, useState } from "react";
import type { DemoProps } from "./DemoFrame";

const STOPS = [
  { at: 0, label: "Overview", text: "The screen starts at the beginning of the wall." },
  { at: 1 / 3, label: "Layer 2", text: "Moving it reveals the next part of the content." },
  { at: 2 / 3, label: "Layer 3", text: "Each position can carry its own content." },
  { at: 1, label: "Layer 4", text: "The last position closes the story." },
];
const nearest = (x: number) => STOPS.reduce((b, s, i) => (Math.abs(s.at - x) < Math.abs(STOPS[b].at - x) ? i : b), 0);

/** The built-in wall graphic: abstract columns and markers. `lit` is the layer seen through the screen. */
function Scene({ lit }: { lit?: boolean }) {
  return (
    <svg viewBox="0 0 1000 300" preserveAspectRatio="none" aria-hidden="true" className="dss-svg" data-lit={lit || undefined}>
      <rect width="1000" height="300" fill={lit ? "#0b3a47" : "#061820"} />
      {[0, 1, 2, 3].map((i) => (
        <g key={i} transform={`translate(${i * 250} 0)`}>
          <rect x="34" y={70 - i * 8} width="182" height={170 + i * 8} rx="6" fill={lit ? "rgba(39,205,216,0.22)" : "none"} stroke={lit ? "#27cdd8" : "#1f5563"} strokeWidth="2" />
          {[0, 1, 2, 3, 4].map((k) => <rect key={k} x={52 + k * 31} y={210 - ((k * 37 + i * 53) % 110)} width="20" height={((k * 37 + i * 53) % 110) + 14} fill={lit ? "#27cdd8" : "#143c47"} opacity={lit ? 0.5 + k * 0.1 : 1} />)}
          <circle cx="125" cy="38" r="15" fill={lit ? "#27cdd8" : "none"} stroke={lit ? "#27cdd8" : "#1f5563"} strokeWidth="2" />
          <text x="125" y="44" textAnchor="middle" fontSize="18" fontWeight="700" fill={lit ? "#02070b" : "#2c7686"}>{i + 1}</text>
        </g>
      ))}
      <path d="M0 262 H1000" stroke={lit ? "#27cdd8" : "#1f5563"} strokeWidth="2" strokeDasharray={lit ? undefined : "4 10"} />
    </svg>
  );
}

/**
 * Sliding Screen, conceptually: a screen on a rail in front of a wall; where it stands decides what it shows. Drag it, or focus it and use
 * the arrow keys, Home and End. The company profile describes a moving-screen interface for guided content navigation; the number of
 * positions and the graphics here are illustrative.
 */
export default function SlidingScreen({ images, reduced }: DemoProps) {
  const [x, setX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const track = useRef<HTMLDivElement>(null);
  const grab = useRef<{ px: number; x0: number } | null>(null);
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  const stop = nearest(x);

  const down = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    grab.current = { px: e.clientX, x0: x }; e.currentTarget.setPointerCapture(e.pointerId); setDragging(true);
  };
  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = grab.current, el = track.current; if (!g || !el) return;
    const travel = el.getBoundingClientRect().width * 0.72 || 1;
    setX(clamp(g.x0 + (e.clientX - g.px) / travel));
  };
  const up = () => { grab.current = null; setDragging(false); };
  const key = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 1 / 3 : 0.05;
    if (e.key === "ArrowRight") { e.preventDefault(); setX((v) => clamp(v + step)); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); setX((v) => clamp(v - step)); }
    else if (e.key === "Home") { e.preventDefault(); setX(0); }
    else if (e.key === "End") { e.preventDefault(); setX(1); }
  };
  const wall = images[0], reveal = images[1] ?? images[0];

  return (
    <div className="dss" data-reduced={reduced || undefined}>
      <div ref={track} className="dss-track" data-demo-surface style={{ ["--x" as string]: x.toFixed(4) }} data-drag={dragging || undefined}>
        <div className="dss-wall" aria-hidden="true">{wall ? <span className="dss-img dss-dim" style={{ backgroundImage: `url("${wall}")` }} /> : <Scene />}</div>
        <div
          className="dss-screen"
          role="slider" tabIndex={0}
          aria-label="Screen position" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(x * 100)} aria-valuetext={`${STOPS[stop].label}, ${Math.round(x * 100)} percent along the rail`}
          data-stop={stop}
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key}
        >
          <div className="dss-view" aria-hidden="true">{reveal ? <span className="dss-img" style={{ backgroundImage: `url("${reveal}")` }} /> : <Scene lit />}</div>
          <span className="dss-grip" aria-hidden="true">⟷</span>
        </div>
        <div className="dss-rail" aria-hidden="true" />
      </div>
      <div className="demo-controls" role="group" aria-label="Screen positions">
        {STOPS.map((s, i) => <button key={s.label} type="button" className="chip" data-demo-stop={i} aria-pressed={stop === i} onClick={() => setX(s.at)}>{i + 1}</button>)}
      </div>
      <p className="demo-status" role="status" data-demo-status><b>{STOPS[stop].label}.</b> {STOPS[stop].text}</p>
    </div>
  );
}
