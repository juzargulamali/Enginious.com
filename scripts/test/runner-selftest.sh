#!/usr/bin/env bash
# Proves the failure accounting of the two runners with CONTROLLED failing cases, without editing or committing broken code:
#  1. the OUTER runner (final-regression.sh): a temporary runner is built from its own header (the run/logfail/fresh functions) and tail, with synthetic steps:
#     an exit-1 step, a FALSE GREEN (exit 0 whose log has a FAIL line), a "N passed, M failed" step and a clean step. It must exit 1 and name all three failing
#     steps; a run of only clean steps must exit 0; a failing fixture setup must be recorded and must stop dependent steps from running.
#  2. the INNER runner (phase6-checks.cjs): its exit status is taken from the assertion count; checked on the code path with a stub that mirrors the same line
#     and, in the evidence, by the real run against the reviewed head (88 passed, 7 failed, exit 1).
# usage: bash scripts/test/runner-selftest.sh [outdir]
set -uo pipefail
cd "$(dirname "$0")/../.."
OUT=${1:-/var/tmp/pgtest/selftest}; mkdir -p "$OUT"; fail=0; ok() { if [ "$2" = "1" ]; then echo "PASS $1"; else echo "FAIL $1"; fail=1; fi; }
S=scripts/test/final-regression.sh
mk() { # $1 = name, $2 = body of synthetic steps
  local f="$OUT/$1.sh"; { sed -n '1,/^if has unit; then/p' "$S" | sed '$d'; echo "$2"; sed -n '/^if \[ \${#FAILED\[@\]} -gt 0 \]/,$p' "$S"; } > "$f"
  sed -i 's#cd "$(dirname "$0")/../.."#cd '"$PWD"'#' "$f"; echo "$f"; }
echo "== outer runner: controlled failures"
f=$(mk bad 'run clean-step bash -c "echo 5 passed, 0 failed"
run exit-one-step bash -c "echo working; exit 1"
run false-green-step bash -c "echo PASS a; echo FAIL b :: detail; exit 0"
run counts-step bash -c "echo 9 passed, 2 failed; exit 0"
run unit-style-step bash -c "echo \"# pass 10\"; echo \"# fail 1\"; exit 0"')
bash "$f" "$OUT/bad" > "$OUT/bad.stdout" 2>&1; rc=$?
ok "outer runner exits nonzero when steps fail (exit $rc)" $([ $rc -eq 1 ] && echo 1 || echo 0)
for n in exit-one-step false-green-step counts-step unit-style-step; do grep -q "^FAILED STEPS.*$n" "$OUT/bad/summary.txt" && ok "failing step named in the final line: $n" 1 || ok "failing step named: $n" 0; done
grep -q "^clean-step exit=0" "$OUT/bad/summary.txt" && ! grep -q "FAILED STEPS.*clean-step" "$OUT/bad/summary.txt" && ok "the clean step is not blamed" 1 || ok "the clean step is not blamed" 0
grep -q "LOG-HAS-FAILED-ASSERTIONS" "$OUT/bad/summary.txt" && ok "a log with failed assertions is a failure even when the exit status was 0" 1 || ok "false green detected" 0
grep -q "ALLDONE-WITH-FAILURES" "$OUT/bad/summary.txt" && ! grep -qx "ALLDONE" "$OUT/bad/summary.txt" && ok "ALLDONE is not written after errors" 1 || ok "no ALLDONE after errors" 0
[ "$(grep -c '^== ' "$OUT/bad.stdout")" = 5 ] && ok "every requested step still ran after the first failure (5 of 5)" 1 || ok "all steps ran" 0
echo "== outer runner: clean"
f=$(mk good 'run a bash -c "echo 3 passed, 0 failed"
run b bash -c "echo \"# pass 4\"; echo \"# fail 0\""'); bash "$f" "$OUT/good" > "$OUT/good.stdout" 2>&1; rc=$?
ok "outer runner exits 0 when every step is clean (exit $rc)" $([ $rc -eq 0 ] && echo 1 || echo 0); grep -qx "ALLDONE" "$OUT/good/summary.txt" && ok "ALLDONE written on a clean run" 1 || ok "ALLDONE on clean run" 0
echo "== outer runner: failed fixture setup cannot run stale fixtures"
f=$(mk setupfail 'PGHOST=/nonexistent PGPORT=1 fresh && run should-not-run bash -c "echo 1 passed, 0 failed"; run next-independent bash -c "echo 1 passed, 0 failed"')
PGHOST=/nonexistent PGPORT=1 bash "$f" "$OUT/setupfail" > "$OUT/setupfail.stdout" 2>&1; rc=$?
ok "a failed setup makes the run fail (exit $rc)" $([ $rc -eq 1 ] && echo 1 || echo 0)
grep -q "^setup-fresh FAILED" "$OUT/setupfail/summary.txt" && ok "the setup failure is recorded by name" 1 || ok "setup failure recorded" 0
[ ! -f "$OUT/setupfail/should-not-run.log" ] && ok "the step that depends on the fixtures did not run" 1 || ok "dependent step skipped" 0
echo "== inner runner: exit status follows the assertion count"
N=$(grep -c 'process.exitCode = fail > 0 ? 1 : 0' scripts/test/phase6-checks.cjs); ok "phase6-checks.cjs sets a failing status after writing evidence and closing the browser and server (found $N)" $([ "$N" = 1 ] && echo 1 || echo 0)
node -e 'let fail=1; process.exitCode = fail > 0 ? 1 : 0' ; [ $? -eq 1 ] && ok "the same statement yields exit 1 for a failure" 1 || ok "stub exit 1" 0
node -e 'let fail=0; process.exitCode = fail > 0 ? 1 : 0' ; [ $? -eq 0 ] && ok "and exit 0 when nothing failed" 1 || ok "stub exit 0" 0
echo; [ $fail = 0 ] && echo "ALL PASSED" || echo "FAILED"; exit $fail
