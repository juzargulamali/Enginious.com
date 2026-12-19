"""Regenerates public/hero/*.avif from the original renders in this folder (Pillow with AVIF support).
The supplied WebP files in public/hero are NOT produced here: they are used exactly as delivered and serve as the fallback."""
import os
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, "..", "..", "public", "hero")
for name, widths in (("solutions", (640, 800, 1080, 1902)), ("company", (640, 800, 1080, 1448))):
    src = Image.open(os.path.join(HERE, f"{name}.png")).convert("RGB"); W, H = src.size
    for w in widths:
        im = src if w == W else src.resize((w, round(H * w / W)), Image.LANCZOS)
        im.save(os.path.join(OUT, f"{name}-{w}.avif"), "AVIF", quality=70, speed=2)
