# Hero kit source assets

Supplied by the owner (Enginious Claude Hero Kit). Conceptual AI-generated renders: **not** client work, employee photographs or manufacturing drawings.

- `solutions.png` (1902x827 RGB), `company.png` (1448x1086 RGB): the untouched originals. Source files only; never served.
- `anchors.json`: leader end points, percent of the full uncropped image [x, y].
- Runtime copies are the supplied `web/` WebP variants, used as delivered (no re-compression): `public/hero/solutions-{640,1080,1902}.webp`, `public/hero/company-{640,1080,1448}.webp`.
- The three reference mockups and the ZIP are not committed. The mockups are visual targets only; their text, photographs, counts and links are illustrative.
- `public/hero/*.avif` are derived from the untouched originals above (`encode-avif.py`: Lanczos resize, AVIF quality 70). They are an alternative encoding of the same renders for browsers that read AVIF; the supplied WebP files remain the fallback. Visual equivalence was checked with crops of the fine mesh and metallic edges and with pixel differences (see `docs/test-report.md`, PR #27 follow-up).
