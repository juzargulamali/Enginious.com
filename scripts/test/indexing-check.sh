#!/usr/bin/env bash
# Verifies the indexing safeguards and production-mode behaviour by building the app under several environments.
# Needs the local stand-ins (scripts/test/e2e.sh starts them). Prints PASS/FAIL per check; exits 1 on any failure.
set -uo pipefail
cd "$(dirname "$0")/../.."
bash scripts/test/pg-start.sh >/dev/null; bash scripts/test/db-reset.sh >/dev/null 2>&1; bash scripts/test/start-mock.sh >/dev/null; bash scripts/test/seed-users.sh >/dev/null
source scripts/test/env.sh
PSQL="psql -h /var/tmp/pgtest -p 54329 -U postgres -d enginious_test -q -At"
EID=$($PSQL -c "select id from auth.users where email='editor@test.local'")
as_editor() { $PSQL -c "begin; set local role authenticated; select set_config('request.jwt.claims', '{\"sub\":\"$EID\",\"role\":\"authenticated\"}', true); $1; commit;" >/dev/null; }
# published: a case study, a detailed technology, an article, a hidden-from-search article; unpublished: a project; a real testimonial; fictional sample (cannot publish)
as_editor "insert into content_items (type, slug, title, draft) values
 ('project','alpha-case','Alpha Case','{\"summary\":\"A published case study.\",\"case_study\":true}'),
 ('project','beta-draft','Beta Draft','{\"summary\":\"Never published.\"}'),
 ('technology','gamma-tech','Gamma Tech','{\"summary\":\"A technology.\",\"category\":\"kinetic\",\"detailed\":true}'),
 ('article','delta-story','Delta Story','{\"excerpt\":\"e\",\"body\":\"Body text.\"}'),
 ('article','hidden-story','Hidden Story','{\"excerpt\":\"e\",\"body\":\"Body text.\",\"seo_noindex\":true}'),
 ('testimonial','real-quote','Real Quote','{\"quote\":\"A real approved quote about the work.\",\"speaker_name\":\"Real Person\",\"speaker_role\":\"Director\",\"organisation\":\"Real Org\",\"_permission_confirmed\":true}')"
# the starter-backed types used below must be adopted before the database lets individual items be published (see docs/cms-setup.md section 8)
$PSQL -c "insert into public.cms_type_adoption (type) values ('project'), ('technology') on conflict do nothing" >/dev/null
as_editor "select cms_publish(id) from content_items where slug in ('alpha-case','gamma-tech','delta-story','hidden-story','real-quote')"
rc=0
ck() { if eval "$2"; then echo "  PASS $1"; else echo "  FAIL $1"; rc=1; fi; }
start() { # arguments = env assignments for BUILD and RUN (one per argument, so a value may contain spaces). Every variable the policy
  # reads is cleared first: each case states its whole simulated environment. Nothing outside this shell is changed.
  fuser -k 3301/tcp >/dev/null 2>&1; sleep 0.5; rm -rf .next
  env -u ALLOW_INDEXING -u VERCEL_ENV -u VERCEL_URL -u NEXT_PUBLIC_SITE_URL "$@" npx next build >/var/tmp/pgtest/idx-build.log 2>&1 \
    || { echo "  (build failed once, usually a web-font download; retrying)"; rm -rf .next; env -u ALLOW_INDEXING -u VERCEL_ENV -u VERCEL_URL -u NEXT_PUBLIC_SITE_URL "$@" npx next build >/var/tmp/pgtest/idx-build.log 2>&1; } \
    || { tail -20 /var/tmp/pgtest/idx-build.log; echo "  FAIL build did not complete for: $*"; rc=1; return 1; }
  (env -u ALLOW_INDEXING -u VERCEL_ENV -u VERCEL_URL -u NEXT_PUBLIC_SITE_URL "$@" nohup node node_modules/next/dist/bin/next start -p 3301 >/var/tmp/pgtest/idx-app.log 2>&1 &); sleep 4
}
code() { curl -s -o /dev/null -w '%{http_code}' "localhost:3301$1"; }
# Every signal a crawler can read must say "closed", and the pages must still render. $1 = label, $2 = a host that must appear nowhere
# as a canonical, sitemap entry, structured-data URL or discovery line (a fallback or rejected host).
closed() {
  ck "$1: pages render (home, work, contact 200)" "[ \"\$(code /)\" = 200 ] && [ \"\$(code /work)\" = 200 ] && [ \"\$(code /contact)\" = 200 ]"
  ck "$1: X-Robots-Tag noindex on a public page and on admin and API" "H / | grep -qi 'x-robots-tag: noindex' && H /work/alpha-case | grep -qi 'x-robots-tag: noindex' && H /admin/login | grep -qi 'x-robots-tag: noindex' && H /api/enquiries | grep -qi 'x-robots-tag: noindex'"
  ck "$1: meta robots noindex agrees with the header" "B / | grep -q '<meta name=\"robots\" content=\"noindex' && B /work/alpha-case | grep -q '<meta name=\"robots\" content=\"noindex'"
  ck "$1: robots.txt disallows everything, sitemap is empty, llms.txt is 404" "B /robots.txt | grep -q 'Disallow: /' && ! B /robots.txt | grep -qi 'sitemap' && ! B /sitemap.xml | grep -q '<loc>' && [ \"\$(code /llms.txt)\" = 404 ]"
  ck "$1: no canonical link and no public URL in structured data" "! B / | grep -q 'rel=\"canonical\"' && ! B /work/alpha-case | grep -q 'rel=\"canonical\"' && ! B / | grep -q '\"url\":\"http'"
  [ -n "${2:-}" ] && ck "$1: the rejected or fallback host ($2) is in no canonical, sitemap, robots.txt or structured data" "! B /work/alpha-case | grep -qE 'rel=\"canonical\" href=\"[^\"]*$2' && ! B /sitemap.xml | grep -q '$2' && ! B /robots.txt | grep -q '$2' && ! B / | grep -oE '<script type=\"application/ld\\+json\">[^<]*' | grep -q '$2'"
}
H() { curl -s -D - -o /dev/null "localhost:3301$1"; }
B() { curl -s "localhost:3301$1"; }

echo "== A. production deployment, indexing NOT enabled (the state until launch)"
start VERCEL_ENV=production NEXT_PUBLIC_SITE_URL=https://www.example.org
ck "home sends X-Robots-Tag noindex" "H / | grep -qi 'x-robots-tag: noindex'"
ck "home has <meta robots noindex>" "B / | grep -q '<meta name=\"robots\" content=\"noindex'"
ck "robots.txt disallows everything" "B /robots.txt | grep -q 'Disallow: /' && ! B /robots.txt | grep -qi '^Allow'"
ck "robots.txt is exactly 'User-Agent: * / Disallow: /' (no AI crawler groups, no sitemap line)" "[ \"\$(B /robots.txt | tr -d '\r' | sed '/^\$/d')\" = \"\$(printf 'User-Agent: *\nDisallow: /')\" ]"
ck "llms.txt does not exist while indexing is off" "[ \"\$(curl -s -o /dev/null -w '%{http_code}' localhost:3301/llms.txt)\" = 404 ]"
ck "sitemap is empty" "! B /sitemap.xml | grep -q '<loc>'"
ck "the CMS-published real testimonial is shown" "B / | grep -q 'Real Org'"
ck "NO fictional sample text anywhere in the page or its data (even with ?samples=1)" "! curl -s 'localhost:3301/?samples=1' | grep -qiE 'Alex Sample|Sample Organisation|Sample · fictional'"
ck "sample text is not in any client JavaScript either" "! grep -rqE 'Alex Sample|Sample Organisation' .next/static"
ck "admin pages send noindex and no-store" "H /admin/login | grep -qi 'x-robots-tag: noindex' && H /admin/login | grep -qi 'cache-control: no-store'"
ck "the API is noindex" "H /api/enquiries | grep -qi 'x-robots-tag: noindex'"
ck "unpublished project is not in the data (404)" "[ \"\$(curl -s -o /dev/null -w '%{http_code}' localhost:3301/work/beta-draft)\" = 404 ]"

echo "== B. preview deployment WITH ALLOW_INDEXING=true (a stray variable must not matter)"
start VERCEL_ENV=preview ALLOW_INDEXING=true NEXT_PUBLIC_SITE_URL=https://www.example.org
ck "preview stays noindex (header)" "H / | grep -qi 'x-robots-tag: noindex'"
ck "preview stays noindex (meta)" "B / | grep -q '<meta name=\"robots\" content=\"noindex'"
ck "preview robots.txt disallows everything" "B /robots.txt | grep -q 'Disallow: /'"
ck "preview robots.txt names no AI crawler and no sitemap" "! B /robots.txt | grep -qiE 'GPTBot|OAI-SearchBot|ClaudeBot|Sitemap'"
ck "preview has no llms.txt" "[ \"\$(curl -s -o /dev/null -w '%{http_code}' localhost:3301/llms.txt)\" = 404 ]"
ck "preview sitemap is empty (no preview hostname advertised)" "! B /sitemap.xml | grep -q '<loc>'"

echo "== C. production with ALLOW_INDEXING=true but NO public origin (or a vercel.app one)"
start VERCEL_ENV=production ALLOW_INDEXING=true
ck "no configured public origin => still noindex" "H / | grep -qi 'x-robots-tag: noindex' && B /robots.txt | grep -q 'Disallow: /'"
start VERCEL_ENV=production ALLOW_INDEXING=true NEXT_PUBLIC_SITE_URL=https://enginious-com.vercel.app
ck "a vercel.app origin => still noindex" "H / | grep -qi 'x-robots-tag: noindex' && ! B /sitemap.xml | grep -q '<loc>'"

echo "== D. launched: production, ALLOW_INDEXING=true, real public origin"
start VERCEL_ENV=production ALLOW_INDEXING=true NEXT_PUBLIC_SITE_URL=https://www.example.org
ck "public pages are no longer noindex" "! H / | grep -qi 'x-robots-tag: noindex' && ! B / | grep -q '<meta name=\"robots\" content=\"noindex'"
ck "robots.txt allows crawling, lists the sitemap on the PUBLIC origin" "B /robots.txt | grep -q 'Allow: /' && B /robots.txt | grep -q 'Sitemap: https://www.example.org/sitemap.xml'"
ck "robots.txt still disallows /admin and /api" "B /robots.txt | grep -q 'Disallow: /admin' && B /robots.txt | grep -q 'Disallow: /api'"
# default Site settings: AI search and answer engines allowed, AI model training crawlers disallowed (three separate groups)
ck "robots.txt allows AI search crawlers but keeps /admin closed for them" "B /robots.txt | awk 'BEGIN{RS=\"\"} /OAI-SearchBot/' | grep -q '^Allow: /' && B /robots.txt | awk 'BEGIN{RS=\"\"} /OAI-SearchBot/' | grep -q 'Disallow: /admin' && B /robots.txt | awk 'BEGIN{RS=\"\"} /OAI-SearchBot/' | grep -q 'Claude-SearchBot'"
ck "robots.txt disallows AI training crawlers by default" "B /robots.txt | awk 'BEGIN{RS=\"\"} /GPTBot/' | grep -q '^Disallow: /\$' && ! B /robots.txt | awk 'BEGIN{RS=\"\"} /GPTBot/' | grep -q '^Allow' && B /robots.txt | awk 'BEGIN{RS=\"\"} /GPTBot/' | grep -q 'Google-Extended'"
ck "llms.txt lists public pages on the public domain only" "B /llms.txt | grep -q 'https://www.example.org/work/alpha-case' && ! B /llms.txt | grep -qE 'vercel\\.app|localhost|/admin|beta-draft|hidden-story'"
ck "admin stays noindex after launch" "H /admin/login | grep -qi 'x-robots-tag: noindex'"
ck "API stays noindex after launch" "H /api/enquiries | grep -qi 'x-robots-tag: noindex'"
ck "sitemap URLs use the public domain only" "B /sitemap.xml | grep -q 'https://www.example.org/work/alpha-case' && ! B /sitemap.xml | grep -qE 'vercel\\.app|localhost'"
ck "sitemap includes published technology and article pages" "B /sitemap.xml | grep -q '/technologies/gamma-tech' && B /sitemap.xml | grep -q '/insights/delta-story'"
ck "sitemap excludes unpublished content" "! B /sitemap.xml | grep -q 'beta-draft'"
ck "sitemap excludes pages marked hide-from-search" "! B /sitemap.xml | grep -q 'hidden-story'"
ck "the hidden article page itself is noindex" "B /insights/hidden-story | grep -q '<meta name=\"robots\" content=\"noindex'"
ck "sitemap excludes the privacy page and admin" "! B /sitemap.xml | grep -qE '/privacy|/admin'"
ck "canonical URLs use the public domain" "B /work/alpha-case | grep -q '<link rel=\"canonical\" href=\"https://www.example.org/work/alpha-case\"'"
ck "structured data URL uses the public domain" "B / | grep -q '\"url\":\"https://www.example.org\"'"
ck "structured data has no ratings or reviews" "! B / | grep -qiE 'aggregateRating|\"@type\":\"Review\"'"
ck "structured data names the three offices by city and country, with no street address" "B / | grep -q '\"addressLocality\":\"Riyadh\",\"addressCountry\":\"SA\"' && B / | grep -q '\"addressLocality\":\"Pozna' && ! B / | grep -q 'streetAddress'"
ck "the homepage has WebSite structured data on the public domain" "B / | grep -q '\"@type\":\"WebSite\"'"
ck "a case study has breadcrumb and CreativeWork structured data, and no client relationship in it" "B /work/alpha-case | grep -q '\"@type\":\"BreadcrumbList\"' && B /work/alpha-case | grep -q '\"@type\":\"CreativeWork\"' && ! B /work/alpha-case | grep -qE '\"(sponsor|funder|customer)\"'"
ck "unknown pages are 404 and noindex" "[ \"\$(curl -s -o /dev/null -w '%{http_code}' localhost:3301/nope)\" = 404 ] && B /nope | grep -q 'noindex'"
ck "privacy: noindex, keeps its own canonical, not in the sitemap" "B /privacy | grep -q '<meta name=\"robots\" content=\"noindex' && B /privacy | grep -q '<link rel=\"canonical\" href=\"https://www.example.org/privacy\"' && ! B /sitemap.xml | grep -q '/privacy'"
ck "project brief: noindex, NO canonical, not in the sitemap or llms.txt" "B /project-brief | grep -q '<meta name=\"robots\" content=\"noindex' && ! B /project-brief | grep -q 'rel=\"canonical\"' && ! B /sitemap.xml | grep -q '/project-brief' && ! B /llms.txt | grep -q '/project-brief'"
ck "llms.txt: every link is on the public origin and no heading is empty" "! B /llms.txt | grep -oE '\\]\\([^)]*\\)' | grep -vq '](https://www.example.org' && ! B /llms.txt | awk 'prev ~ /^## / && \$0 == \"\" {bad=1} {prev=\$0} END{exit bad?0:1}'"

echo "== E. settings that must NOT open indexing, and must not break rendering (simulated environments, production build each)"
start VERCEL_ENV=production ALLOW_INDEXING=true NEXT_PUBLIC_SITE_URL=https://demo.vercel.app.
closed "E1 trailing-dot Vercel host" "demo.vercel.app"
start VERCEL_ENV=production ALLOW_INDEXING=true NEXT_PUBLIC_SITE_URL=https://localhost
closed "E2 https://localhost" "localhost"
start ALLOW_INDEXING=true NEXT_PUBLIC_SITE_URL=https://www.example.org
ck "E3 valid origin but VERCEL_ENV unset: closed (header, meta, robots, sitemap, llms)" "H / | grep -qi 'x-robots-tag: noindex' && B / | grep -q '<meta name=\"robots\" content=\"noindex' && B /robots.txt | grep -q 'Disallow: /' && ! B /sitemap.xml | grep -q '<loc>' && [ \"\$(code /llms.txt)\" = 404 ]"
start "NEXT_PUBLIC_SITE_URL=not a URL"
closed "E4 'not a URL', no VERCEL_URL, indexing off" "not a URL"
start VERCEL_ENV=production ALLOW_INDEXING=true "NEXT_PUBLIC_SITE_URL=not a URL" VERCEL_URL=fixture-deploy-abc123.vercel.app
closed "E5 'not a URL' with VERCEL_URL, production, opt-in set" "fixture-deploy-abc123.vercel.app"
ck "E5: the deployment host is used for rendering only (sharing image address), which is the approved closed-mode behaviour" "B / | grep -q '<meta property=\"og:image\" content=\"https://fixture-deploy-abc123.vercel.app/'"

fuser -k 3301/tcp >/dev/null 2>&1
exit $rc
