"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { VideoSpec } from "@/lib/video";
import { VideoPlayer } from "./video/VideoPlayer";

const PLAYING = "enginious:video-playing";

/**
 * A full video player that gives way when another one on the page starts. VideoPlayer itself keeps no shared state, so a page with
 * several of them could play two at once; each SoloVideo announces when its own player starts and every other one stops: a file is
 * paused where it is, an embedded player (YouTube, Drive) goes back to its poster, which also unloads the frame.
 */
export function SoloVideo({ video, title, posterImageId }: { video: VideoSpec; title: string; posterImageId?: string }) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const [round, setRound] = useState(0);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const announce = () => window.dispatchEvent(new CustomEvent(PLAYING, { detail: id }));
    const onClick = (e: MouseEvent) => { if ((e.target as Element | null)?.closest?.(".vp-play")) announce(); };
    const onOther = (e: Event) => {
      if ((e as CustomEvent<string>).detail === id) return;
      const file = el.querySelector("video");
      if (file) file.pause(); else if (el.querySelector("iframe")) setRound((n) => n + 1);
    };
    el.addEventListener("click", onClick);
    el.addEventListener("play", announce, true); // media events do not bubble: listen in the capture phase
    window.addEventListener(PLAYING, onOther);
    return () => { el.removeEventListener("click", onClick); el.removeEventListener("play", announce, true); window.removeEventListener(PLAYING, onOther); };
  }, [id]);
  return <div ref={root}><VideoPlayer key={round} video={video} title={title} posterImageId={posterImageId} /></div>;
}
