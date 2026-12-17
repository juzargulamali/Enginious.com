#!/usr/bin/env python3
"""Builds the team checklist from ONE source (docs/handover/tasks.json):
  - the table at the top of docs/content-todo.md (between the TEAM-CHECKLIST markers)
  - docs/handover/Enginious-website-team-checklist.docx, for forwarding to staff
Run by hand after editing tasks.json:  python3 scripts/handover/build_team_checklist.py
Needs python-docx on the machine that runs it. It is NOT a dependency of the website and nothing in the site imports it."""
import json, re, pathlib
ROOT = pathlib.Path(__file__).resolve().parents[2]
D = json.loads((ROOT / "docs/handover/tasks.json").read_text())
ROLES, TASKS = D["roles"], D["tasks"]
COLS = [("id", "ID"), ("p", "Pri."), ("record", "Page or record"), ("path", "Where in the CMS (path and field)"), ("source", "Source material"), ("steps", "Steps"), ("accept", "Done when"), ("proof", "Proof"), ("dep", "Depends on"), ("status", "Status")]
INTRO = ("One list for everyone. Each task says where to go in the CMS, what to enter, and how to know it is done. "
         "Priority: P1 is needed before launch, P2 should be done for launch, P3 can follow. "
         "Nothing on this list has been done on the live CMS by the developer. "
         "Marketing campaigns, lead management and growth reporting are handled in Enginious OS, not in the website CMS.")

# ---------------------------------------------------------------- markdown block
cell = lambda s: str(s).replace("|", "/").replace("\n", " ")
md = [f"_Generated from `docs/handover/tasks.json` on {D['updated']}. Edit that file and run `python3 scripts/handover/build_team_checklist.py`; do not edit this table by hand. Word version for staff: `docs/handover/Enginious-website-team-checklist.docx`._", "", INTRO, ""]
for key, name in ROLES.items():
    rows = [t for t in TASKS if t["role"] == key]
    md += [f"### {name} ({len(rows)} tasks)", "", "| " + " | ".join(h for _, h in COLS) + " | Assignee | Due |", "|" + "---|" * (len(COLS) + 2)]
    md += ["| " + " | ".join(cell(t[k]) for k, _ in COLS) + " |  |  |" for t in rows] + [""]
md += [f"### {D['example']['title']}", ""] + [f"- {l}" for l in D["example"]["lines"]] + [""]
p = ROOT / "docs/content-todo.md"; s = p.read_text()
s, n = re.subn(r"(<!-- TEAM-CHECKLIST:START -->\n).*?(<!-- TEAM-CHECKLIST:END -->)", lambda m: m.group(1) + "\n".join(md) + "\n" + m.group(2), s, flags=re.S)
assert n == 1, "markers not found in docs/content-todo.md"
p.write_text(s)

# ---------------------------------------------------------------- DOCX
from docx import Document
from docx.enum.section import WD_ORIENT
from docx.enum.text import WD_BREAK
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Mm, Pt, RGBColor
TEAL, DARK = RGBColor(0x26, 0x79, 0x8D), RGBColor(0x0B, 0x1C, 0x26)
doc = Document()
sec = doc.sections[0]; sec.orientation = WD_ORIENT.LANDSCAPE; sec.page_width, sec.page_height = Mm(297), Mm(210)
for side in ("left_margin", "right_margin"): setattr(sec, side, Mm(12))
sec.top_margin, sec.bottom_margin = Mm(14), Mm(14)
base = doc.styles["Normal"]; base.font.name = "Calibri"; base.font.size = Pt(9.5)
for lvl, size in ((1, 20), (2, 14), (3, 11)):
    st = doc.styles[f"Heading {lvl}"]; st.font.name = "Calibri"; st.font.size = Pt(size); st.font.bold = True; st.font.color.rgb = TEAL if lvl > 1 else DARK
def shade(c, hexcol):
    tcPr = c._tc.get_or_add_tcPr(); sh = OxmlElement("w:shd"); sh.set(qn("w:val"), "clear"); sh.set(qn("w:color"), "auto"); sh.set(qn("w:fill"), hexcol); tcPr.append(sh)
def keep_together(row):
    trPr = row._tr.get_or_add_trPr(); c = OxmlElement("w:cantSplit"); c.set(qn("w:val"), "true"); trPr.append(c)
def fixed(table, widths):
    tblPr = table._tbl.tblPr; lay = OxmlElement("w:tblLayout"); lay.set(qn("w:type"), "fixed"); tblPr.append(lay)
    for i, w in enumerate(widths): table.columns[i].width = Mm(w)
def repeat_header(row):
    trPr = row._tr.get_or_add_trPr(); h = OxmlElement("w:tblHeader"); h.set(qn("w:val"), "true"); trPr.append(h)
def para(text, bold=False, size=None, style=None):
    q = doc.add_paragraph(style=style); r = q.add_run(text); r.bold = bold
    if size: r.font.size = Pt(size)
    return q
doc.add_heading("Enginious website: team checklist", 1)
para(f"All phases. Current as of {D['updated']}. The website code is complete and under a feature and code freeze; the site is not launched and none of the tasks below is done unless it says so.", size=11)
para(INTRO)
doc.add_heading("How to use this document", 2)
for l in ["Find your role's table. Work from P1 downwards.", "Each row is one task. 'Where in the CMS' gives the menu path and the exact field name as it appears on screen.",
          "'Done when' is the test. 'Proof' is what to send back (never customer details, passwords or private links).", "Write your name and a date in the last two columns and return the document to the owner.",
          "If something on the live site already looks done, tick it: several items are marked 'Verify' because the developer could not see the live CMS."]:
    para(l, style="List Bullet")
doc.add_heading("Summary", 2)
t = doc.add_table(rows=1, cols=5); t.style = "Light Grid Accent 1"
for i, h in enumerate(["Role", "Tasks", "P1", "P2", "P3"]): t.rows[0].cells[i].text = h
for key, name in ROLES.items():
    rows = [x for x in TASKS if x["role"] == key]; c = t.add_row().cells
    for i, v in enumerate([name, len(rows)] + [sum(1 for x in rows if x["p"] == f"P{n}") for n in (1, 2, 3)]): c[i].text = str(v)
WIDTHS = [14, 10, 23, 36, 24, 46, 33, 20, 16, 19, 17, 15]  # mm, sums to about 273 (the printable width)
for key, name in ROLES.items():
    doc.add_paragraph().add_run().add_break(WD_BREAK.PAGE)
    doc.add_heading(name, 2)
    rows = [x for x in TASKS if x["role"] == key]
    heads = [h for _, h in COLS] + ["Assignee", "Due date"]
    tb = doc.add_table(rows=1, cols=len(heads)); tb.style = "Table Grid"; tb.autofit = False
    for i, h in enumerate(heads):
        c = tb.rows[0].cells[i]; c.text = ""; r = c.paragraphs[0].add_run(h); r.bold = True; r.font.size = Pt(8.5); r.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF); shade(c, "26798D"); c.width = Mm(WIDTHS[i])
    repeat_header(tb.rows[0]); fixed(tb, WIDTHS)
    for x in rows:
        row = tb.add_row(); keep_together(row); cells = row.cells
        for i, (k, _) in enumerate(COLS):
            cells[i].text = ""; r = cells[i].paragraphs[0].add_run(str(x[k])); r.font.size = Pt(8); r.bold = k == "id"; cells[i].width = Mm(WIDTHS[i])
            if k == "p" and x[k] == "P1": shade(cells[i], "D9F3F5")
        for i in (len(COLS), len(COLS) + 1): cells[i].width = Mm(WIDTHS[i])
doc.add_paragraph().add_run().add_break(WD_BREAK.PAGE)
doc.add_heading(D["example"]["title"], 2)
for l in D["example"]["lines"]: para(l)
doc.add_heading("Picture sizes at a glance", 2)
tb = doc.add_table(rows=1, cols=4); tb.style = "Light Grid Accent 1"
for i, h in enumerate(["Picture", "Size", "Shape and format", "Notes"]): tb.rows[0].cells[i].text = h
for row in [("Technology photograph", "2400 px wide or more (1800 minimum)", "3:2 landscape, JPEG or WebP, up to about 4 MB", "The first public picture is the card and page picture"),
            ("Showroom cut-out", "about 1600 px on the long side", "PNG or WebP with real transparency, under 1.5 MB", "Product fills the frame and stands on the bottom edge"),
            ("Project cover", "2400 px wide or more", "3:2 landscape, JPEG or WebP", "Keep the subject out of the bottom third"),
            ("Project gallery", "2400 px wide or more", "Landscape first, JPEG or WebP", "A caption for each picture"),
            ("Regional hero", "1800 px wide or more", "3:2 landscape", "Taken in that market"),
            ("Showreel poster", "1920 × 1080", "16:9, under 500 kB", "Shown before the video plays"),
            ("Default sharing image", "1200 × 630 or larger", "Landscape, public", "Used when a page has no picture of its own"),
            ("Video", "1080p", "16:9, YouTube link or MP4 (H.264)", "Keep preview files under about 8 MB")]:
    c = tb.add_row().cells
    for i, v in enumerate(row): c[i].text = v
out = ROOT / "docs/handover/Enginious-website-team-checklist.docx"; doc.save(out)
print(f"{len(TASKS)} tasks -> docs/content-todo.md and {out.relative_to(ROOT)}")
