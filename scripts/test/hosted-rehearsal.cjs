// LOCAL REHEARSAL of scripts/hosted-verify/run.cjs against the stand-ins. This proves the script works; it is NOT a hosted result.
const { spawnSync } = require("child_process");
const fs = require("fs"), RESULT = (process.env.HOSTED_RESULT_FILE || "/var/tmp/pgtest/rehearsal/rehearsal.json"); fs.mkdirSync(require("path").dirname(RESULT), { recursive: true }); // the result file lives in a folder this script creates
const r = spawnSync("node", ["scripts/hosted-verify/run.cjs"], { stdio: "inherit", env: { ...process.env, HOSTED_MODE: "local-rehearsal", HOSTED_BASE_URL: process.argv[2] || "http://localhost:3300", ADMIN_EMAIL: "admin@test.local", ADMIN_PASSWORD: "correct-horse-battery", EDITOR_EMAIL: "editor@test.local", EDITOR_PASSWORD: "correct-horse-battery", HOSTED_RESULT_FILE: RESULT } });
process.exit(r.status ?? 1);
