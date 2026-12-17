#!/usr/bin/env python3
"""Builds the owner handover files (needs python-docx and openpyxl; NOT website dependencies):
  docs/handover/Enginious-legacy-url-register.xlsx   from docs/url-migration/enginious-ae-url-map.csv (26 rows)
  docs/handover/Enginious-owner-launch-checklist.docx
Run by hand:  python3 scripts/handover/build_owner_deliverables.py
Nothing here approves anything: every approval cell is written as 'pending' and every hosted check as 'not tested'."""
import csv, pathlib, datetime
ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / "docs/handover"
DATE = "17 December 2026"

# ------------------------------------------------------------------ Excel register
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.worksheet.datavalidation import DataValidation
rows = list(csv.DictReader(open(ROOT / "docs/url-migration/enginious-ae-url-map.csv")))
assert len(rows) == 26, len(rows)
def action(r):
    d = r["proposed_disposition"].lower()
    if d.startswith("keep (same path; never"): return "Keep (no rule)"
    if d.startswith("keep (same path apart"): return "Keep (no rule needed)"
    if d.startswith("keep the address"): return "Serve in place (no redirect)"
    if d.startswith("301 proposed"): return "301 redirect (proposed)"
    if d.startswith("301 suggested"): return "301 redirect (suggested, unreviewed)"
    if d.startswith("retire"): return "Retire: 404 or 410 (suggested)"
    if d.startswith("review: the same article"): return "Decide: republish under Insights, or 410"
    if d.startswith("review"): return "Owner to decide (no destination proposed)"
    return r["proposed_disposition"]
def dest(r):
    c = r["candidate_destination"]
    return {"(served in place)": "Same address (served in place)", "(none yet)": "None yet", "(none)": "None (answers 404 or 410; never home)"}.get(c, c)
def reason(r):
    s = r["proposed_disposition"].rstrip(".")
    bits = [s, "Local check: " + r["destination_checked_locally"]]
    if r["notes"]: bits.append(r["notes"])
    return ". ".join(bits)
wb = Workbook(); ws = wb.active; ws.title = "Register"
H = ["#", "Current URL (old path on enginious.ae)", "Recommended destination", "Recommended action", "Reason", "Source of the address",
     "Owner approval status", "Owner comments", "Hosted verification status", "Hosted verification notes"]
ws.append(H)
for i, r in enumerate(rows, 1):
    ws.append([i, r["old_path"], dest(r), action(r), reason(r), r["evidence"], "Pending", "", "Not tested", ""])
fill = PatternFill("solid", fgColor="0B1C26")
for c in ws[1]: c.font = Font(bold=True, color="FFFFFF"); c.fill = fill; c.alignment = Alignment(wrap_text=True, vertical="top")
for col, w in zip("ABCDEFGHIJ", (4, 46, 30, 30, 70, 34, 18, 40, 20, 40)): ws.column_dimensions[col].width = w
for row in ws.iter_rows(min_row=2):
    for c in row: c.alignment = Alignment(wrap_text=True, vertical="top")
    row[6].fill = PatternFill("solid", fgColor="FFF4CE"); row[7].fill = PatternFill("solid", fgColor="FFF4CE")
ws.freeze_panes = "C2"; ws.auto_filter.ref = f"A1:J{len(rows)+1}"
dv1 = DataValidation(type="list", formula1='"Pending,Approved,Rejected,Changed (see comments)"', allow_blank=False)
dv2 = DataValidation(type="list", formula1='"Not tested,Passed on rehearsal host,Failed,Not applicable"', allow_blank=False)
ws.add_data_validation(dv1); ws.add_data_validation(dv2)
dv1.add(f"G2:G{len(rows)+1}"); dv2.add(f"I2:I{len(rows)+1}")
n = wb.create_sheet("Read me")
for line in [
    f"Enginious legacy address register. Prepared {DATE}. {len(rows)} addresses.",
    "NOTHING IN THIS FILE IS APPROVED. Every owner approval is 'Pending' and every hosted check is 'Not tested'.",
    "Recommended destinations and actions are suggestions. Ten addresses came from the owner's list; sixteen more were found in the old sitemap and are unreviewed.",
    "Rules: map only to a verified equivalent; never send an old page with no equivalent to the home page; one hop; never redirect a path to itself.",
    "Owner: set 'Owner approval status' for each row (yellow cells) and write any change in 'Owner comments'. Return the file to the developer; approved rows are then loaded in CMS > Redirects (launch step D6).",
    "'Hosted verification status' is filled in after the rehearsal on the rehearsal host (QA-07), with and without the trailing slash. Local tests used fixtures only, not the old site.",
    "Still needed from the owner (docs/url-migration.md): a crawl or Search Console export to confirm the list is complete, top landing pages and linked-to pages, every externally linked download, and the final public host.",
    "Source of truth: docs/url-migration/enginious-ae-url-map.csv. This workbook is generated from it by scripts/handover/build_owner_deliverables.py.",
]: n.append([line])
n.column_dimensions["A"].width = 150
for r_ in n.iter_rows():
    for c in r_: c.alignment = Alignment(wrap_text=True, vertical="top")
wb.save(OUT / "Enginious-legacy-url-register.xlsx")

# ------------------------------------------------------------------ Owner checklist (exact execution order)
# (phase, step, what you do, prerequisites, done when, related)
S = [
("A. Decisions and approvals (nothing is changed on the live site)", [
 ("Approve content", "In the CMS, tick the permission and approval boxes only for clients, logos, testimonials and portraits you hold written approval for; read the three office records (Dubai, Riyadh, Poznań); decide the homepage client list.", "Team has entered the P1 content (team checklist).", "No published client, testimonial or portrait lacks approval; the three offices read the same everywhere. Content health shows no blocker.", "OWN-01, OWN-06, OWN-11; stop/go S1, S2"),
 ("Company profile PDF decision and file", "Decide: keep, replace or retire the old profile. If kept or replaced, approve the file; the team uploads it in the CMS (Media) and publishes it as the company profile.", "An approved PDF.", "Decision written down. If kept or replaced: the approved file is published in the CMS and, on the rehearsal host later, answers at /company-profile.pdf and at the old WordPress address with no redirect.", "OWN-03, CON-14; S12 (stays STOP until step {redir})"),
 ("Legacy address decisions (26 addresses)", "Open Enginious-legacy-url-register.xlsx. For each row set Approved, Rejected or Changed and add comments. Send the old site's full address export (Search Console or crawl), the top landing and externally linked pages, and every linked download.", "The register (this pack); access to Search Console or a crawl.", "All 26 rows have a decision and the developer has your export. No row is approved on the developer's say-so.", "OWN-03; S6, S11 (stays STOP until step {redir})"),
 ("Public address", "Decide the one public host: www.enginious.ae or enginious.ae. The other will redirect to it in one hop. Today the old site answers on the bare host.", "None.", "A written decision naming one https host.", "OWN-02; D1"),
 ("AI crawler policy", "Read docs/seo-crawlers.md. Decide the two switches separately: AI search and answer engines (suggested: allowed) and AI model training crawlers (suggested: not allowed). Do not set them yet.", "None.", "Both decisions written down. They are set in CMS > Site settings > Search and AI crawlers only after launch step {index}.", "OWN-04; S10"),
 ("Analytics and consent", "Decide whether to use analytics at launch and which privacy-friendly provider. If yes, approve the privacy notice naming the provider. If no, leave analytics unset (no script, no banner).", "Provider chosen, if any.", "Decision recorded; privacy notice approved (needed either way).", "OWN-05; S5"),
]),
("B. Accounts, plans and hosting configuration (you or IT; the developer does not purchase or upgrade)", [
 ("Vercel plan", "Confirm the Vercel team is on Pro (the Hobby plan is non-commercial) and who has access.", "Vercel account owner login.", "Plan shows Pro; named people have access.", "LAUNCH.md F"),
 ("Supabase plan", "Confirm the Supabase project is on Pro (backups, no pausing). Confirm who has access and, if offered on your plan, turn on MFA for CMS users.", "Supabase owner login.", "Plan shows Pro; backups are listed.", "LAUNCH.md F; docs/security.md"),
 ("Production email delivery", "Choose the email provider, verify the sender domain and sender address, and decide the fallback recipients. You (or IT) save the provider key in Vercel; do not paste it into chat or documents.", "Domain DNS access for the provider's verification records (additions only).", "Sender verified at the provider. A test goes to ONE authorised address on a preview (step {enquiry}) before production is switched on.", "docs/cms-setup.md; S3"),
 ("Environment variables (names only; values stay in Vercel)", "In Vercel > Settings > Environment Variables set, by scope: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY (Production and Preview, Sensitive); NOTIFY_PROVIDER, RESEND_API_KEY, NOTIFY_FROM, NOTIFY_FALLBACK_TO (when email is chosen; RESEND_API_KEY Sensitive); NOTIFY_OVERRIDE_TO (PREVIEW ONLY, never Production); NEXT_PUBLIC_ANALYTICS_SRC and NEXT_PUBLIC_ANALYTICS_DOMAIN (only if analytics is approved); SETUP_CHECK_TOKEN (rotate or remove). NOT YET: NEXT_PUBLIC_SITE_URL (step {origin}) and ALLOW_INDEXING (step {index}). Optional RATE_LIMIT_SALT.", "Steps 7 to 9; docs/environment.md for each variable.", "Every variable above is present in the right scope; ALLOW_INDEXING is absent; NOTIFY_OVERRIDE_TO is absent from Production.", "docs/environment.md; S9"),
 ("Preview privacy", "Make sure preview deployments are not publicly linked and that /setup-check is retired or its token rotated.", "Step 10.", "Preview addresses are not published anywhere; token rotated or route unused.", "S9"),
 ("Backup and rollback readiness", "Take a fresh database backup (Supabase > Database > Backups) and note a restore point; export enquiries and store the file privately. Know the rollback: redeploy the previous Vercel build; restore saved DNS records (step {dnssave}). Rolling the app back does not give the older inbox the structured-enquiry fields; see LAUNCH.md section C.", "Supabase Pro.", "Today's backup is listed; restore point noted; the previous good deployment is identified in Vercel.", "D2; S8; LAUNCH.md C"),
 ("Save current DNS", "Export every record of the zone (A, AAAA, CNAME, MX, TXT for SPF, DKIM, DMARC, verification records) and the TTLs.", "DNS provider login.", "A saved file that could rebuild the zone.", "D3"),
]),
("C. Hosted verification on previews and the rehearsal host (mandatory; real people, real devices)", [
 ("Hosted enquiry, end to end", "On the hosted preview, send approved test enquiries from Contact and Project Brief using the authorised test identity, with NOTIFY_OVERRIDE_TO set on the preview only. Check each office receives its own.", "Steps 7 to 10 done; test identity approved.", "Confirmation, stored enquiry, inbox entry and email agree, and the right office is used. No real customer is emailed.", "QA-01, QA-05; S3"),
 ("Real-device testing", "Have QA return the device checklists: iPhone Safari, Android Chrome (largest text size too), desktop Firefox and Safari, keyboard only, and a screen reader.", "A preview address.", "QA-02, QA-03, QA-04, QA-06 returned with no blocking defect.", "QA-02 to QA-04, QA-06; S4"),
 ("Rehearsal subdomain", "With the developer add new.enginious.ae in Vercel > Domains (an addition; the live domain is untouched). Confirm the certificate and that the site stays noindex.", "Step {dnssave} (DNS saved); lower the TTL of only the web records that will change, one old TTL ahead (D4).", "200, valid certificate, X-Robots-Tag: noindex.", "D4, D5"),
 ("Load approved redirects and rehearse them", "Only after the register is approved (step 3), the developer loads the approved rows in CMS > Redirects. Test every row with and without the trailing slash on both hosts. Redirect rules take effect on every host of the deployment as soon as they are loaded, so load only approved rows. Test the PDF at both addresses.", "Steps 2 and 3 (approvals) and step {rehearsal}.", "Each approved row: one 301, then 200 (or the decided 404/410). PDF answers as decided with no redirect. The register's 'Hosted verification status' column is updated.", "D6; QA-07; S6, S11, S12 turn Go only here"),
 ("Stop/go review", "Go through the stop/go table in LAUNCH.md section B with the developer. Every row must be Go. S11 and S12 are Go only after step {redir}.", "Steps 1 to {redir}.", "All of S1 to S12 are Go, written down, and you approve each high-impact step.", "OWN-09; LAUNCH.md B"),
]),
("D. Launch day (high-impact; the developer does not do these for you)", [
 ("Point the domain", "Add both hosts in Vercel and change only the web records Vercel shows. Leave MX, SPF, DKIM and DMARC unchanged. The non-chosen host must redirect to the chosen one in one hop.", "Step {stopgo} all Go; backup and saved DNS (steps {backup}, {dnssave}).", "Both hosts open the new site over https; a test email is sent and received.", "D7"),
 ("Set the public origin", "On your word the developer sets NEXT_PUBLIC_SITE_URL to the chosen address as https://host exactly (no path, port or trailing dot), Production scope only, and redeploys.", "Step {domain}.", "Pages name their own canonical address; still noindex.", "D8"),
 ("Smoke test while still closed", "QA checks home, one technology, one case study, each region, Contact (one approved test enquiry), the consent choice if analytics is on, and admin sign-in.", "Step {origin}.", "All correct; the enquiry reaches the right office.", "D9"),
 ("Release indexing, AI crawler switches", "Set ALLOW_INDEXING to exactly true in Production only and redeploy; then set the two AI crawler switches as decided in step 5 and publish Site settings. Check the home page source, /robots.txt, /sitemap.xml and /admin/login.", "Step {smoke} passed.", "No noindex on public pages; robots allows / and closes /admin and /api; the sitemap lists the public pages.", "D10; OWN-04; seo-crawlers.md"),
 ("Submit the sitemap", "Verify the domain in Google Search Console and Bing Webmaster Tools (a DNS TXT record: an addition) and submit /sitemap.xml.", "Step {index}.", "Success in both consoles.", "D11"),
 ("Restore the TTL", "After 48 stable hours put the TTL back to normal.", "Step {sitemap}.", "Done.", "D12"),
]),
("E. After launch", [
 ("Post-launch monitoring", "24 hours: robots, sitemap, three public pages, admin headers, Vercel error log, one enquiry in the inbox with a delivered email; mail still arrives and sends. 7 days: Search Console (pages discovered, nothing blocked, no soft 404), old addresses redirecting, Content health. 30 days: queries and pages, ai-visibility worksheet, redirect hits for old addresses with no row (add rows to the register).", "Launch complete.", "No new errors; pages being indexed; few 404s for old addresses. If not: fix forward, or close indexing (remove ALLOW_INDEXING and redeploy).", "LAUNCH.md E; docs/ai-visibility-worksheet.md"),
 ("Optional decisions at 30 days", "Decide on Experience Finder, Inside the Build, analytics and Arabic. These stay OFF until you decide; each is a separate approved step.", "Launch stable.", "Decisions recorded. Nothing enabled automatically.", "OWN-07, OWN-08, OWN-10"),
]),
]
steps = [(p, i + 1, *s) for i, (p, lst) in enumerate([(a, b) for a, b in S]) for s in lst]
# number steps continuously
num = 0; flat = []
for phase, lst in S:
    for s in lst:
        num += 1; flat.append((phase, num) + s)
assert num == 26, num
KEYS = {"redir": "Load approved redirects", "index": "Release indexing", "origin": "Set the public origin", "dnssave": "Save current DNS", "enquiry": "Hosted enquiry",
        "rehearsal": "Rehearsal subdomain", "stopgo": "Stop/go review", "domain": "Point the domain", "backup": "Backup and rollback", "smoke": "Smoke test", "sitemap": "Submit the sitemap", "optional": "Optional decisions"}
NUMS = {k: next(f[1] for f in flat if f[2].startswith(v)) for k, v in KEYS.items()}
flat = [tuple(x.format(**NUMS) if isinstance(x, str) and "{" in x and "}" in x else x for x in f) for f in flat]
doc_intro_fmt = NUMS

from docx import Document
from docx.enum.section import WD_ORIENT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Mm, Pt, RGBColor
doc = Document(); sec = doc.sections[0]; sec.orientation = WD_ORIENT.LANDSCAPE; sec.page_width, sec.page_height = Mm(297), Mm(210)
for a in ("left_margin", "right_margin"): setattr(sec, a, Mm(12))
sec.top_margin = sec.bottom_margin = Mm(14)
doc.styles["Normal"].font.name = "Calibri"; doc.styles["Normal"].font.size = Pt(9.5)
for lvl, sz in ((1, 20), (2, 13)): st = doc.styles[f"Heading {lvl}"]; st.font.name = "Calibri"; st.font.size = Pt(sz); st.font.color.rgb = RGBColor(0x0B, 0x1C, 0x26) if lvl == 1 else RGBColor(0x26, 0x79, 0x8D)
def shade(c, col):
    p = c._tc.get_or_add_tcPr(); s = OxmlElement("w:shd"); s.set(qn("w:val"), "clear"); s.set(qn("w:color"), "auto"); s.set(qn("w:fill"), col); p.append(s)
def hdr(row):
    t = row._tr.get_or_add_trPr(); h = OxmlElement("w:tblHeader"); h.set(qn("w:val"), "true"); t.append(h)
def nosplit(row):
    t = row._tr.get_or_add_trPr(); h = OxmlElement("w:cantSplit"); h.set(qn("w:val"), "true"); t.append(h)
doc.add_heading("Enginious website: owner launch checklist", 1)
doc.add_paragraph(f"For Juzar. Prepared {DATE}. The website engineering is complete and under code freeze; the site is NOT launched. "
                  "This list is everything you personally need to do, in the order to do it. Do not skip ahead: each step lists what must be done first and how you know it is finished. "
                  "Never paste secret values (keys, tokens, passwords) into chat, documents or the repository; they live only in Vercel and Supabase.")
doc.add_paragraph("Hard stops: S11 (one-hop redirects) and S12 (company profile PDF) stay STOP until the hosted rehearsal (step {redir}) passes. The 26 legacy address decisions are not approved until you approve them in the register. Experience Finder and Inside the Build stay off until you decide (step {optional}). The team's content work is on the separate team CMS checklist; it is not marked done here.")
W = (10, 38, 90, 48, 62, 29)
for phase in dict.fromkeys(f[0] for f in flat):
    doc.add_heading(phase, 2)
    t = doc.add_table(rows=1, cols=6); t.style = "Table Grid"; t.autofit = False
    lay = OxmlElement("w:tblLayout"); lay.set(qn("w:type"), "fixed"); t._tbl.tblPr.append(lay)
    for i, h in enumerate(("Step", "What", "What you do", "Prerequisites", "Done when (completion criteria)", "Related")):
        c = t.rows[0].cells[i]; c.text = ""; r = c.paragraphs[0].add_run(h); r.bold = True; r.font.color.rgb = RGBColor(255, 255, 255); shade(c, "0B1C26")
    hdr(t.rows[0])
    for f in [x for x in flat if x[0] == phase]:
        row = t.add_row(); nosplit(row)
        for i, v in enumerate((str(f[1]), f[2], f[3], f[4], f[5] + "\n[ ] Done  Date: ________", f[6])): row.cells[i].text = v
        row.cells[1].paragraphs[0].runs[0].bold = True
    for row in t.rows:
        for i, w in enumerate(W): row.cells[i].width = Mm(w)
doc.add_heading("Environment variable names (values are never written here)", 2)
doc.add_paragraph("NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, NOTIFY_PROVIDER, RESEND_API_KEY, NOTIFY_FROM, NOTIFY_FALLBACK_TO, NOTIFY_OVERRIDE_TO (Preview only), NEXT_PUBLIC_ANALYTICS_SRC, NEXT_PUBLIC_ANALYTICS_DOMAIN, SETUP_CHECK_TOKEN, RATE_LIMIT_SALT (optional), NEXT_PUBLIC_SITE_URL (launch step {origin}), ALLOW_INDEXING (launch step {index}). Full table with scopes: docs/environment.md.")
doc.add_heading("Rollback in one place", 2)
for l in ("Domain: restore the DNS records saved in step {dnssave} (takes one TTL). Mail records are never changed.",
          "Application: redeploy the previous good Vercel build. Structured-enquiry fields will not show in an older inbox (LAUNCH.md section C).",
          "Indexing: remove ALLOW_INDEXING and redeploy; the site returns to noindex.",
          "Redirects: disable the rows in CMS > Redirects.",
          "Database: restore from the backup of step {backup} only on the developer's advice."):
    doc.add_paragraph(l, style="List Bullet")
for q in doc.paragraphs:
    for r in q.runs:
        if "{" in r.text: r.text = r.text.format(**NUMS)
doc.save(OUT / "Enginious-owner-launch-checklist.docx")
print("ok", len(rows), "register rows;", num, "owner steps")
