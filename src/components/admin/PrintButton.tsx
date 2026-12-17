"use client";

/** Prints the current page; the admin print stylesheet leaves only the brief (admin.css, "@media print"). */
export function PrintButton({ label = "Print brief" }: { label?: string }) {
  return <button type="button" className="adm-btn" onClick={() => window.print()} data-print>{label}</button>;
}
