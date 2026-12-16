"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ComponentType } from "react";
import { demoDef } from "@/lib/demos";
import "./demos.css";

/** What every demonstration receives. `images` are approved CMS pictures (may be empty: each demonstration has built-in abstract graphics). */
export interface DemoProps { images: string[]; reduced: boolean; active: boolean; /** true once the visitor has operated the demonstration */ touched: boolean }

// One loader per demonstration: the code of a demonstration is downloaded only when its frame comes near the screen.
const LOADERS: Record<string, () => Promise<{ default: ComponentType<DemoProps> }>> = {
  "tri-helix": () => import("./TriHelix"),
  "sliding-screen": () => import("./SlidingScreen"),
  "kinetic-wall": () => import("./KineticWall"),
};

const mq = "(prefers-reduced-motion: reduce)";
const subscribe = (cb: () => void) => { const m = window.matchMedia(mq); m.addEventListener("change", cb); return () => m.removeEventListener("change", cb); };

/**
 * The shared shell of an interactive demonstration: lazy loading, the "conceptual" label, the instruction line, Reset, the reduced-motion
 * flag and an on-screen flag (demonstrations stop moving when they are not visible). The demonstration itself only draws and handles input.
 */
export function DemoFrame({ type, name, images = [] }: { type: string; name: string; images?: string[] }) {
  const def = demoDef(type);
  const root = useRef<HTMLDivElement>(null);
  const [Comp, setComp] = useState<ComponentType<DemoProps> | null>(null);
  const [failed, setFailed] = useState(false);
  const [active, setActive] = useState(false);
  const [run, setRun] = useState(0);
  const [touched, setTouched] = useState(false); // the on-stage cue is shown until the visitor first operates the demonstration
  const reduced = useSyncExternalStore(subscribe, () => window.matchMedia(mq).matches, () => false);

  useEffect(() => {
    const el = root.current, load = LOADERS[type];
    if (!el || !load) return;
    let dead = false, asked = false;
    const near = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting || asked) return;
      asked = true; near.disconnect();
      load().then((m) => { if (!dead) setComp(() => m.default); }).catch(() => { if (!dead) setFailed(true); });
    }, { rootMargin: "400px 0px" });
    near.observe(el);
    const seen = new IntersectionObserver(([e]) => setActive(e.isIntersecting), { threshold: 0.15 });
    seen.observe(el);
    const vis = () => { if (document.hidden) setActive(false); };
    document.addEventListener("visibilitychange", vis);
    return () => { dead = true; near.disconnect(); seen.disconnect(); document.removeEventListener("visibilitychange", vis); };
  }, [type]);

  if (!def || !LOADERS[type]) return null;
  const touch = () => { if (!touched) setTouched(true); };
  return (
    <div ref={root} className="demo" data-demo={type} data-demo-state={Comp ? "ready" : failed ? "failed" : "waiting"} data-demo-reduced={reduced || undefined} data-demo-active={active || undefined}>
      <div className="demo-top">
        <p className="eyebrow">Interactive demonstration <span className="demo-tag">Conceptual</span></p>
        <button type="button" className="demo-reset" data-demo-reset onClick={() => { setRun((n) => n + 1); setTouched(false); }} disabled={!Comp}>Reset</button>
      </div>
      <p className="demo-hint" data-demo-hint>{def.hint}</p>
      <div className="demo-stage" onPointerDownCapture={touch} onKeyDownCapture={touch}>
        {Comp ? <Comp key={run} images={images} reduced={reduced} active={active} touched={touched} />
          : <p className="demo-wait muted">{failed ? `The ${name} demonstration could not be loaded. The rest of the page is unaffected.` : "Loading the demonstration…"}</p>}
        {Comp && !touched && <span className="demo-cue" data-demo-cue aria-hidden="true"><i />{def.cue}</span>}
      </div>
      <p className="demo-note">Conceptual demonstration · not to scale · it illustrates the idea, not the exact product, movement range or content</p>
    </div>
  );
}
