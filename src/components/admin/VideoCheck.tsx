"use client";

import { useState, useTransition } from "react";
import { verifyVideoSource } from "@/app/(admin)/admin/actions/media";
import { classifyVideoUrl, MEDIA_COMPATIBILITY, MEDIA_COMPATIBILITY_NOTE, VIDEO_STATUS_LABEL, type VideoCheckResult } from "@/lib/cms/video-check";

const TONE: Record<VideoCheckResult["status"], string> = { verified: "adm-alert-ok", not_verified: "adm-alert-warn", unsupported_source: "adm-alert-error", invalid_url: "adm-alert-error" };

/**
 * "Check this video" for the editor. Nothing is requested until the button is pressed, and the result belongs to the address that
 * was checked: change the address and the old result is no longer shown. An obviously wrong address is answered in the browser
 * without a request; everything else asks the video's own source once, through the server.
 */
export function VideoCheck({ url }: { url?: string }) {
  const [res, setRes] = useState<{ url: string; result: VideoCheckResult } | null>(null);
  const [pending, start] = useTransition();
  const value = (url ?? "").trim();
  const shown = res && res.url === value ? res.result : null;
  const check = () => {
    const c = classifyVideoUrl(value);
    if ("result" in c) { setRes({ url: value, result: c.result }); return; }
    start(async () => {
      try { setRes({ url: value, result: await verifyVideoSource(value) }); }
      catch { setRes({ url: value, result: { status: "not_verified", source: null, message: "The check could not be run just now. Try again in a moment." } }); }
    });
  };
  return (
    <div className="adm-vcheck">
      <div className="adm-vcheck-row">
        <button type="button" className="adm-btn adm-btn-sm" onClick={check} disabled={pending || !value}>{pending ? "Checking..." : "Check this video"}</button>
        {!value && <span className="adm-help">Enter a video address to check it.</span>}
        {shown && <span className="adm-badge" data-s={shown.status === "verified" ? "published" : shown.status === "not_verified" ? "draft" : "failed"}>{VIDEO_STATUS_LABEL[shown.status]}</span>}
      </div>
      <div aria-live="polite">{shown && <p className={`adm-alert ${TONE[shown.status]}`} role="status" data-status={shown.status}>{shown.message}</p>}</div>
      <details>
        <summary>Which video addresses work?</summary>
        <dl>{MEDIA_COMPATIBILITY.map((c) => <div key={c.source}><dt>{c.label}</dt><dd>{c.can}</dd><dd>{c.cannot}</dd></div>)}</dl>
        <p style={{ margin: "8px 0 0" }}>{MEDIA_COMPATIBILITY_NOTE}</p>
      </details>
    </div>
  );
}
