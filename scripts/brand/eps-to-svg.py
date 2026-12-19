#!/usr/bin/env python3
"""Convert the supplied brand EPS files (Serif Affinity export: plain m/l/c/closepath + fill/eofill + setcolor only,
no fonts, no transforms) into self-contained SVG. Every coordinate is copied verbatim; only the y axis is flipped
(PostScript origin is bottom-left). No lettering is redrawn. Usage: eps-to-svg.py in.eps out.svg [--symbol]
  --symbol  keep only the symbol groups (those whose bounding box lies left of SYMBOL_MAX_X) and crop to them."""
import re, sys
def parse(path):
    t = open(path, encoding="latin-1").read()
    hi = re.search(r"%%HiResBoundingBox:\s*([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)", t)
    x0, y0, x1, y1 = map(float, hi.groups())
    body = t.split("%%EndProlog")[1]
    groups, cur, pts = [], [], []
    colour = None
    for ln in body.splitlines():
        s = ln.strip()
        if not s or s.startswith("%"): continue
        p = s.split()
        op = p[-1]
        if op in ("m", "l", "c") and len(p) in (3, 5, 7):
            nums = [float(v) for v in p[:-1]]
            cur.append((op, nums)); pts += nums
        elif op == "closepath": cur.append(("z", []))
        elif op == "setcolor": colour = tuple(float(v) for v in p[:3])
        elif op in ("fill", "eofill"):
            groups.append({"ops": cur, "rule": "evenodd" if op == "eofill" else "nonzero", "colour": colour})
            cur = []
        elif op in ("newpath", "gsave", "grestore", "showpage", "end", "setcolorspace"): pass
        else: raise SystemExit("unexpected PostScript operator: " + s)
    return (x0, y0, x1, y1), groups
def fmt(v): return ("%.3f" % v).rstrip("0").rstrip(".")
def hexc(c): return "#%02x%02x%02x" % tuple(round(v * 255) for v in c)
def bbox(g):
    xs, ys = [], []
    for op, n in g["ops"]:
        xs += n[0::2]; ys += n[1::2]
    return min(xs), min(ys), max(xs), max(ys)
def build(src, out, symbol_only=False, symbol_max_x=None):
    (x0, y0, x1, y1), groups = parse(src)
    H = y1
    if symbol_only:
        groups = [g for g in groups if bbox(g)[2] <= symbol_max_x]
        bb = [bbox(g) for g in groups]
        x0, x1 = min(b[0] for b in bb), max(b[2] for b in bb)
        y0, y1 = min(b[1] for b in bb), max(b[3] for b in bb)
    paths = []
    for g in groups:
        d = []
        for op, n in g["ops"]:
            if op == "z": d.append("Z"); continue
            v = []
            for i in range(0, len(n), 2): v += [fmt(n[i]), fmt(H - n[i + 1])]
            d.append(op.upper() + " ".join(v))
        paths.append('<path fill="%s"%s d="%s"/>' % (hexc(g["colour"]), ' fill-rule="evenodd"' if g["rule"] == "evenodd" else "", "".join(d)))
    top, bot = H - y1, H - y0
    w, h = x1 - x0, bot - top
    svg = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="%s %s %s %s" width="%s" height="%s" role="img" aria-label="Enginious">'
           % (fmt(x0), fmt(top), fmt(w), fmt(h), fmt(w), fmt(h))) + "".join(paths) + "</svg>\n"
    open(out, "w").write(svg)
    return len(paths), (w, h)
if __name__ == "__main__":
    a = sys.argv
    if "--list" in a:
        _, gs = parse(a[1])
        for i, g in enumerate(gs): print(i, hexc(g["colour"]), g["rule"], [round(v, 1) for v in bbox(g)])
    else:
        sym = "--symbol" in a
        print(build(a[1], a[2], sym, float(a[a.index("--symbol") + 1]) if sym else None))
