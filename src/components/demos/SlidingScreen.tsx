"use client";

import { useEffect, useRef, useState } from "react";
import type { DemoProps } from "./DemoFrame";

const STOPS = [
  { at: 0, label: "Position 1", text: "The screen stands at the first part of the wall and brings that part to life." },
  { at: 1 / 3, label: "Position 2", text: "Moved along, it reveals what belongs to the next part." },
  { at: 2 / 3, label: "Position 3", text: "Each position can carry its own content." },
  { at: 1, label: "Position 4", text: "The last position closes the story." },
];
const nearest = (x: number) => STOPS.reduce((b, s, i) => (Math.abs(s.at - x) < Math.abs(STOPS[b].at - x) ? i : b), 0);

/**
 * The built-in wall: one line running through four abstract exhibits. On the wall itself they are quiet outlines, like a printed graphic;
 * seen through the screen (`lit`) the same exhibits are filled, lit and connected. The relationship is the point: the screen shows a
 * richer layer of exactly what stands behind it. Abstract shapes only; nothing here is real content.
 */
function Scene({ lit }: { lit?: boolean }) {
  const line = lit ? "#7df3fa" : "#1f5563", fill = lit ? "rgba(39,205,216,0.28)" : "none", solid = lit ? "#27cdd8" : "#17414c";
  const sw = lit ? 2.5 : 2;
  return (
    <svg viewBox="0 0 1000 300" preserveAspectRatio="none" aria-hidden="true" className="dss-svg" data-lit={lit || undefined}>
      <defs>
        <linearGradient id={lit ? "dss-l" : "dss-d"} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={lit ? "#0f4a59" : "#071c25"} /><stop offset="1" stopColor={lit ? "#06202a" : "#040f15"} /></linearGradient>
      </defs>
      <rect width="1000" height="300" fill={`url(#${lit ? "dss-l" : "dss-d"})`} />
      {lit && [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => <path key={i} d={`M${i * 100 + 50} 0 V300`} stroke="#27cdd8" strokeOpacity="0.08" />)}
      <path d="M0 236 H1000" stroke={line} strokeWidth={sw} strokeDasharray={lit ? undefined : "3 9"} />
      {/* 1: a sphere with meridians */}
      <g transform="translate(125 0)" fill="none" stroke={line} strokeWidth={sw}>
        <circle cx="0" cy="130" r="62" fill={fill} /><ellipse cx="0" cy="130" rx="26" ry="62" /><path d="M-62 130 H62 M-54 100 H54 M-54 160 H54" />
        <path d="M0 192 V236" />{lit && <circle cx="0" cy="236" r="7" fill="#e9feff" stroke="none" />}
      </g>
      {/* 2: rising columns */}
      <g transform="translate(375 0)" fill={fill} stroke={line} strokeWidth={sw}>
        {[0, 1, 2, 3, 4].map((k) => <rect key={k} x={-70 + k * 30} y={196 - [58, 96, 72, 128, 104][k]} width="20" height={[58, 96, 72, 128, 104][k]} fill={lit ? solid : "none"} fillOpacity={lit ? 0.45 + k * 0.12 : 1} />)}
        <path d="M0 196 V236" fill="none" />{lit && <circle cx="0" cy="236" r="7" fill="#e9feff" stroke="none" />}
      </g>
      {/* 3: a ring of connected nodes */}
      <g transform="translate(625 0)" fill="none" stroke={line} strokeWidth={sw}>
        <path d="M0 68 L54 99 V161 L0 192 L-54 161 V99 Z" fill={fill} /><path d="M0 68 V192 M-54 99 L54 161 M54 99 L-54 161" strokeOpacity="0.6" />
        {[[0, 68], [54, 99], [54, 161], [0, 192], [-54, 161], [-54, 99]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="7" fill={solid} />)}
        <path d="M0 192 V236" />{lit && <circle cx="0" cy="236" r="7" fill="#e9feff" stroke="none" />}
      </g>
      {/* 4: stepped blocks */}
      <g transform="translate(875 0)" fill={fill} stroke={line} strokeWidth={sw}>
        <rect x="-70" y="120" width="44" height="76" /><rect x="-22" y="72" width="44" height="124" fill={lit ? solid : "none"} fillOpacity="0.6" /><rect x="26" y="146" width="44" height="50" />
        <path d="M0 196 V236" fill="none" />{lit && <circle cx="0" cy="236" r="7" fill="#e9feff" stroke="none" />}
      </g>
      {[0, 1, 2, 3].map((i) => <text key={i} x={125 + i * 250} y="276" textAnchor="middle" fontSize="20" fontWeight="700" fontFamily="ui-monospace, monospace" fill={lit ? "#e9feff" : "#2c7686"}>{`0${i + 1}`}</text>)}
    </svg>
  );
}

/**
 * Sliding Screen, conceptually: a screen on a rail in front of a wall; where it stands decides what it shows. Drag it, or focus it and use
 * the arrow keys, Home and End. The company profile describes a moving-screen interface for guided content navigation; the number of
 * positions and the graphics here are illustrative.
 */
export default function SlidingScreen({ images, reduced, active, touched }: DemoProps) {
  const [x, setX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const track = useRef<HTMLDivElement>(null);
  const grab = useRef<{ px: number; x0: number } | null>(null);
  const used = useRef(false);
  const timers = useRef<number[]>([]);
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  const stop = nearest(x);
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);
  useEffect(() => { if (touched) used.current = true; }, [touched]);
  // Once, when it first comes on screen: the screen glides a short way along the rail and back, to show that it moves.
  const introduced = useRef(false);
  useEffect(() => {
    if (!active || reduced || introduced.current) return;
    introduced.current = true;
    const go = (to: number, at: number) => timers.current.push(window.setTimeout(() => { if (!used.current) setX(to); }, at));
    go(0.16, 900); go(0, 1800);
  }, [active, reduced]);

  const down = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    used.current = true;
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
    const set = (f: (v: number) => number) => { e.preventDefault(); used.current = true; setX(f); };
    if (e.key === "ArrowRight") set((v) => clamp(v + step));
    else if (e.key === "ArrowLeft") set((v) => clamp(v - step));
    else if (e.key === "Home") set(() => 0);
    else if (e.key === "End") set(() => 1);
  };
  const wall = images[0], reveal = images[1] ?? images[0];

  return (
    <div className="dss" data-reduced={reduced || undefined}>
      <div ref={track} className="dss-track" data-demo-surface style={{ ["--x" as string]: x.toFixed(4) }} data-drag={dragging || undefined}>
        <div className="dss-wall" aria-hidden="true">{wall ? <span className="dss-img dss-dim" style={{ backgroundImage: `url("${wall}")` }} /> : <Scene />}</div>
        <div className="dss-shadow" aria-hidden="true" />
        <div
          className="dss-screen"
          role="slider" tabIndex={0}
          aria-label="Screen position" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(x * 100)} aria-valuetext={`${STOPS[stop].label}, ${Math.round(x * 100)} percent along the rail`}
          data-stop={stop}
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key}
        >
          <div className="dss-view" aria-hidden="true">{reveal ? <span className="dss-img" style={{ backgroundImage: `url("${reveal}")` }} /> : <Scene lit />}</div>
          <span className="dss-glass" aria-hidden="true" />
          <span className="dss-grip" aria-hidden="true"><i />Drag<i /></span>
        </div>
        <div className="dss-rail" aria-hidden="true">{STOPS.map((s, i) => <i key={i} data-on={stop === i || undefined} style={{ left: `calc(${s.at} * 72% + 14%)` }} />)}</div>
      </div>
      <div className="demo-controls" role="group" aria-label="Screen positions">
        {STOPS.map((s, i) => <button key={s.label} type="button" className="chip" data-demo-stop={i} aria-pressed={stop === i} aria-label={s.label} onClick={() => { used.current = true; setX(s.at); }}>{`0${i + 1}`}</button>)}
      </div>
      <p className="demo-status" role="status" data-demo-status><b>{STOPS[stop].label}.</b> {STOPS[stop].text}</p>
    </div>
  );
}
